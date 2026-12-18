// furina-baileys — auth-store.ts
// Multi-backend auth state.
//
// The file backend is built in (that is what `useMultiFileAuthState` uses).
// SQLite / MongoDB / Redis are OPTIONAL external drivers, resolved lazily via
// dynamic import so a normal install never pulls them in.
//
// Every backend speaks the same `AuthStore` record contract.
// Every helper retains `{ state, saveCreds }`; internally owned DB wrappers can be
// closed through `closeAuthState()` without changing that historical shape.

import { Boom } from '@hapi/boom'
import { mkdir, stat, unlink } from 'fs/promises'
import { join } from 'path'
import { proto } from '../../WAProto/index.js'
import type { AuthStateOptions, AuthStore, AuthenticationCreds, SignalDataTypeMap } from '../Types'
import { initAuthCreds } from './auth-utils'
import { BufferJSON } from './generics'
import { quoteSQLiteIdentifier } from './auth/sqlite-identifier'
import { hardenSqliteAuthFile } from './auth/sqlite-permissions'
import {
	closeAfterFailedInitialization,
	closeAuthState,
	closeOnce,
	exposeLegacyAuthenticationState,
	manageAuthenticationState,
	type AuthenticationStateResult,
	type ManagedAuthenticationState
} from './auth/owned-resource'
import {
	assertCredentialsObject,
	assertCredentialsShape,
	missingFileOnly,
	parseAuthRecord,
	storedString
} from './auth/read-validation'
import {
	atomicWriteFile,
	clearAuthFiles,
	listRecordFiles,
	quarantineFile,
	sweepTempFiles,
	pruneQuarantineFiles,
	acquireSessionLock,
	releaseSessionLock,
	safeAuthFileName,
	withFileLock,
	writeCredsFile,
	readCredsFile,
	readTextOrNull,
	type AuthRecoveryOptions,
	type FileAuthOptions
} from './auth/file-io'

export type { AuthStore, AuthStateOptions }
export type { AuthenticationStateResult, ManagedAuthenticationState }
export { closeAuthState }

/** Record key holding AuthenticationCreds. Shared so backup/migration tooling
 * can identify the creds record without re-deriving the naming scheme. */
export const CREDS_KEY = 'creds.json'

const recordKey = (type: string, id: string) => `${type}-${id}.json`

const decodeRecord = <T>(raw: string, type: string): T => {
	const value = parseAuthRecord(raw)
	if (type === 'app-state-sync-key' && value) {
		return proto.Message.AppStateSyncKeyData.fromObject(value) as unknown as T
	}

	return value as T
}

type LooseModule = Record<string, unknown>

interface SqliteStatement {
	all: (...params: unknown[]) => unknown[]
	run: (...params: unknown[]) => unknown
}

interface SqliteDb {
	prepare: (sql: string) => SqliteStatement
	close?: () => void
}

/**
 * Resolves an optional external dependency. The specifier is a variable so
 * TypeScript cannot resolve it statically — these packages are absent from a
 * normal install.
 */
const lazyLoad = async (specifier: string): Promise<LooseModule> => {
	try {
		return (await import(/* webpackIgnore: true */ specifier)) as LooseModule
	} catch {
		throw new Error(
			`[furina-auth] optional peer dependency "${specifier}" tidak ditemukan. Install untuk memakai backend ini.`
		)
	}
}

/**
 * Builds an `AuthenticationState` on top of an arbitrary {@link AuthStore}.
 * This is the shared core used by every `useXAuthState` helper.
 */
export interface QuarantineCapable {
	quarantine: (key: string) => Promise<string | null>
}

/** A store that can move a corrupt record aside (the file store can; databases leave it in place). */
export type FileAuthStore = AuthStore & QuarantineCapable

export const makeAuthStateFromStore = async (
	store: AuthStore,
	options: AuthRecoveryOptions = {}
): Promise<AuthenticationStateResult> => {
	const rawCreds = await store.get(CREDS_KEY)
	if (rawCreds !== null && typeof rawCreds !== 'string') {
		throw new Error('Stored authentication credentials are malformed')
	}
	const parsed = rawCreds === null ? initAuthCreds() : parseAuthRecord(rawCreds)
	assertCredentialsObject(parsed)
	if (rawCreds !== null) assertCredentialsShape(parsed)
	const creds = parsed as AuthenticationCreds

	const quarantine = async (key: string, error: unknown) => {
		const capable = store as Partial<QuarantineCapable>
		const quarantinedTo = typeof capable.quarantine === 'function' ? await capable.quarantine(key) : null
		// emitRecovery not imported here; keep parity with file-io by no-op emit (options.onRecovery handled by caller if needed)
		try {
			options.onRecovery?.({ type: 'key-quarantined', key, reason: error, quarantinedTo })
		} catch {}
	}

	return {
		state: {
			creds,
			keys: {
				get: async <T extends keyof SignalDataTypeMap>(
					type: T,
					ids: string[]
				): Promise<Record<string, SignalDataTypeMap[T]>> => {
					const wanted = ids.map(id => recordKey(String(type), id))
					const found = await store.getMany(wanted)
					const data: Record<string, SignalDataTypeMap[T]> = {}

					for (const id of ids) {
						const key = recordKey(String(type), id)
						const raw = found[key]
						if (raw === undefined) {
							data[id] = null as never
							continue
						}

						try {
							data[id] = decodeRecord<SignalDataTypeMap[T]>(raw, String(type))
						} catch (error) {
							if (options.onCorruptKey !== 'quarantine') throw error

							await quarantine(key, error)
							data[id] = null as never
						}
					}

					return data
				},
				set: async (data: Record<string, unknown>) => {
					for (const category in data) {
						const entries = data[category] as Record<string, unknown>
						for (const id in entries) {
							const value = entries[id]
							const key = recordKey(category, id)
							if (value) {
								await store.set(key, JSON.stringify(value, BufferJSON.replacer))
							} else {
								await store.remove(key)
							}
						}
					}
				}
			}
		},
		saveCreds: async () => {
			await store.set(CREDS_KEY, JSON.stringify(creds, BufferJSON.replacer))
		}
	}
}

// ── file backend (default) ───────────────────────────────────────────────
export const createFileAuthStore = async (folder: string, options: FileAuthOptions = {}): Promise<FileAuthStore> => {
	const info = await stat(folder).catch(missingFileOnly)
	if (info && !info.isDirectory()) {
		throw new Error(`found something that is not a directory at ${folder}`)
	}
	if (!info) await mkdir(folder, { recursive: true })
	if (options.lockSession) await acquireSessionLock(folder)

	try {
		await sweepTempFiles(folder)
		await pruneQuarantineFiles(folder, options.maxQuarantineFiles)
	} catch (error) {
		if (options.lockSession) await releaseSessionLock(folder).catch(() => undefined)
		throw error
	}

	const path = (key: string) => join(folder, safeAuthFileName(key))

	const read = async (key: string): Promise<string | null> => {
		const file = path(key)
		if (key === CREDS_KEY) return (await readCredsFile(file, options))?.raw ?? null

		return withFileLock(file, () => readTextOrNull(file))
	}

	const write = async (key: string, value: string): Promise<void> => {
		const file = path(key)
		if (key === CREDS_KEY) return writeCredsFile(file, value)

		return withFileLock(file, () => atomicWriteFile(file, value, options.fsyncKeys !== false))
	}

	return {
		backend: 'file',
		get: read,
		getMany: async keys => {
			const out: Record<string, string> = {}
			for (const key of keys) {
				const value = await read(key)
				if (value !== null) out[key] = value
			}
			return out
		},
		set: write,
		setMany: async entries => {
			for (const [key, value] of Object.entries(entries)) {
				await write(key, value)
			}
		},
		remove: async key => {
			const file = path(key)
			try {
				await withFileLock(file, () => unlink(file))
				return true
			} catch (error) {
				if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return false
				throw error
			}
		},
		keys: () => listRecordFiles(folder),
		clear: () => clearAuthFiles(folder),
		quarantine: key => {
			const file = path(key)
			return withFileLock(file, () => quarantineFile(file))
		},
		close: options.lockSession
			? closeOnce(async () => {
					await releaseSessionLock(folder)
				})
			: undefined
	}
}

// ── optional backends (lazy dynamic imports) ─────────────────────────────
const validChangeCount = (value: unknown): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value >= 0

const changeCountFrom = (value: unknown): number | undefined => {
	if (!value || typeof value !== 'object') return undefined
	const changes = (value as { changes?: unknown }).changes
	return validChangeCount(changes) ? changes : undefined
}

/**
 * Builds an `AuthStore` over an already-open SQLite database. The caller owns the
 * connection (and is responsible for creating the table) — this keeps the store
 * pure enough to unit test against a mock `prepare()`.
 *
 * `compareAndSet` is exposed only when the driver can report a reliable affected
 * row count, either in the `run()` result or through SQLite's connection-local
 * `changes()` function. Without that capability recovery uses the documented
 * non-atomic read-before-restore fallback instead of guessing.
 */
export const createSQLiteAuthStore = (db: SqliteDb, table = 'furina_auth'): AuthStore => {
	const identifier = quoteSQLiteIdentifier(table)
	const read = async (key: string): Promise<string | null> => {
		const rows = db.prepare('SELECT value FROM ' + identifier + ' WHERE key = ?').all(key) as {
			value: string
		}[]
		return rows.length ? storedString(rows[0]?.value) : null
	}
	const changesStatement = (() => {
		try {
			const statement = db.prepare('SELECT changes() AS changes')
			return changeCountFrom(statement.all()[0]) === undefined ? undefined : statement
		} catch {
			return undefined
		}
	})()

	const store: AuthStore = {
		backend: 'sqlite',
		get: read,
		getMany: async keys => {
			const out: Record<string, string> = {}
			for (const key of keys) {
				const value = await read(key)
				if (value !== null) out[key] = value
			}
			return out
		},
		set: async (key, value) => {
			db.prepare('INSERT OR REPLACE INTO ' + identifier + ' (key, value) VALUES (?, ?)').run(key, value)
		},
		setMany: async entries => {
			for (const [key, value] of Object.entries(entries)) {
				db.prepare('INSERT OR REPLACE INTO ' + identifier + ' (key, value) VALUES (?, ?)').run(key, value)
			}
		},
		remove: async key => {
			const result = db.prepare('DELETE FROM ' + identifier + ' WHERE key = ?').run(key)
			if (result && typeof (result as { then?: unknown }).then === 'function') {
				throw new Error('SQLite remove requires a synchronous driver result')
			}

			const direct = changeCountFrom(result)
			if (direct !== undefined) return direct > 0
			if (!changesStatement) return true

			const fallback = changeCountFrom(changesStatement.all()[0])
			if (fallback === undefined) {
				throw new Error('SQLite driver did not report whether the delete was applied')
			}

			return fallback > 0
		},
		keys: async () => (db.prepare('SELECT key FROM ' + identifier).all() as { key: string }[]).map(row => row.key),
		clear: async () => {
			db.prepare('DELETE FROM ' + identifier).run()
		}
	}

	if (changesStatement) {
		store.compareAndSet = async (key, expected, replacement) => {
			const result =
				replacement === null
					? db.prepare('DELETE FROM ' + identifier + ' WHERE key = ? AND value = ?').run(key, expected)
					: db
							.prepare('UPDATE ' + identifier + ' SET value = ? WHERE key = ? AND value = ?')
							.run(replacement, key, expected)
			if (result && typeof (result as { then?: unknown }).then === 'function') {
				throw new Error('SQLite compareAndSet requires a synchronous driver result')
			}

			const direct = changeCountFrom(result)
			if (direct !== undefined) return direct === 1

			const fallback = changeCountFrom(changesStatement.all()[0])
			if (fallback === undefined) {
				throw new Error('SQLite driver did not report whether the conditional write was applied')
			}

			return fallback === 1
		}
	}

	return store
}

export const useSQLiteAuthState = async (
	folder: string,
	options: AuthStateOptions = {}
): Promise<AuthenticationStateResult> => {
	const table = options.table ?? 'furina_auth'
	const identifier = quoteSQLiteIdentifier(table)
	const mod = await lazyLoad('better-sqlite3')
	const Database = mod['default'] as new (path: string) => SqliteDb
	const path = options.path ?? join(folder, 'auth.db')

	const db = new Database(path)
	const close = closeOnce(() => db.close?.())
	return closeAfterFailedInitialization(async () => {
		db.prepare('PRAGMA journal_mode = WAL').run()
		db.prepare('PRAGMA synchronous = FULL').run()
		db.prepare('CREATE TABLE IF NOT EXISTS ' + identifier + ' (key TEXT PRIMARY KEY, value TEXT)').run()
		// Covers files present now; sidecars created later follow SQLite/driver behavior.
		await hardenSqliteAuthFile(path)
		return exposeLegacyAuthenticationState(
			manageAuthenticationState(await makeAuthStateFromStore(createSQLiteAuthStore(db, table)), close)
		)
	}, close)
}

/**
 * Builds an `AuthStore` over an already-connected MongoDB collection. `close` is
 * optional — pass the client's disconnect when the store also owns the session.
 */
export const createMongoAuthStore = (collection: MongoCollectionLike, close?: () => Promise<void>): AuthStore => ({
	backend: 'mongodb',
	get: async key => {
		const record = await collection.findOne({ key })
		return record === null ? null : storedString(record.value)
	},
	getMany: async keys => {
		const out: Record<string, string> = {}
		const rows = await collection.find({ key: { $in: keys } }).toArray()
		for (const row of rows) out[row.key] = storedString(row.value)
		return out
	},
	set: async (key, value) => {
		await collection.replaceOne({ key }, { key, value }, { upsert: true })
	},
	setMany: async entries => {
		for (const [key, value] of Object.entries(entries)) {
			await collection.replaceOne({ key }, { key, value }, { upsert: true })
		}
	},
	remove: async key => {
		const result = await collection.deleteOne({ key })
		const deleted = (result as { deletedCount?: unknown } | undefined)?.deletedCount
		if (deleted === undefined) return true
		if (typeof deleted !== 'number' || !Number.isInteger(deleted) || deleted < 0) {
			throw new Error('MongoDB driver returned an invalid deletedCount')
		}
		return deleted > 0
	},
	keys: async () => (await collection.find({}, { projection: { key: 1 } }).toArray()).map(row => row.key),
	clear: async () => {
		await collection.deleteMany({})
	},
	close: close ? closeOnce(close) : undefined
})

export const useMongoDBAuthState = async (options: AuthStateOptions = {}): Promise<AuthenticationStateResult> => {
	const mod = await lazyLoad('mongodb')
	const MongoClient = mod['MongoClient'] as new (url: string) => MongoClientLike
	const client = new MongoClient(options.url ?? 'mongodb://127.0.0.1:27017')
	const close = closeOnce(() => client.close())
	return closeAfterFailedInitialization(async () => {
		await client.connect()
		const database = options.database ?? 'furina'
		const collectionName = options.table ?? 'auth'
		const collection = client.db(database).collection(collectionName) as MongoCollectionLike
		return exposeLegacyAuthenticationState(
			manageAuthenticationState(await makeAuthStateFromStore(createMongoAuthStore(collection)), close)
		)
	}, close)
}

/** Escape Redis glob metacharacters so a literal prefix never widens a match. */
const escapeRedisGlob = (value: string): string => value.replace(/[\\*?[\]]/g, '\\$&')

/**
 * Builds an `AuthStore` over an already-connected Redis client. `prefix` isolates
 * one session inside a shared database.
 */
export const createRedisAuthStore = (
	client: RedisClientLike,
	prefix = 'furina:auth:',
	options: { ownership?: 'owned' | 'borrowed' } = {}
): AuthStore => {
	if (typeof prefix !== 'string' || prefix.length === 0) {
		throw new Boom('Redis auth prefix must be a non-empty string', { statusCode: 400 })
	}

	const pattern = `${escapeRedisGlob(prefix)}*`

	return {
		backend: 'redis',
		get: async key => await client.get(prefix + key),
		getMany: async keys => {
			if (keys.length === 0) return {}

			const values = await client.mGet(keys.map(key => prefix + key))
			const out: Record<string, string> = {}
			keys.forEach((key, index) => {
				const value = values[index]
				if (value !== null && value !== undefined) out[key] = value
			})
			return out
		},
		set: async (key, value) => {
			await client.set(prefix + key, value)
		},
		setMany: async entries => {
			for (const [key, value] of Object.entries(entries)) {
				await client.set(prefix + key, value)
			}
		},
		remove: async key => {
			const deleted = await client.del([prefix + key])
			return typeof deleted === 'number' ? deleted > 0 : true
		},
		keys: async () =>
			(await client.keys(pattern)).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)),
		clear: async () => {
			const matched = new Set<string>()
			let cursor = '0'

			if (typeof client.scan === 'function') {
				do {
					const reply = await client.scan(cursor, { MATCH: pattern, COUNT: 100 })
					cursor = String(reply.cursor)
					for (const key of reply.keys) {
						if (key.startsWith(prefix)) matched.add(key)
					}
				} while (cursor !== '0')
			} else {
				for (const key of await client.keys(pattern)) {
					if (key.startsWith(prefix)) matched.add(key)
				}
			}

			const keys = [...matched]
			if (keys.length === 0) return

			const deleteKeys = typeof client.unlink === 'function' ? client.unlink.bind(client) : client.del.bind(client)
			for (let index = 0; index < keys.length; index += 100) {
				await deleteKeys(keys.slice(index, index + 100))
			}
		},
		close: closeOnce(async () => {
			if (options.ownership !== 'borrowed') await client.quit()
		})
	}
}

export const useRedisAuthState = async (options: AuthStateOptions = {}): Promise<AuthenticationStateResult> => {
	const mod = await lazyLoad('redis')
	const createClient = mod['createClient'] as (opts?: RedisCreateClientOptions) => RedisClientLike
	const prefix = `${options.table ?? 'furina:auth'}:`
	const client = createClient({
		url: options.url,
		RESP: 2,
		commandOptions: { timeout: 30_000 }
	})
	const close = closeOnce(async () => {
		if (client.isOpen !== false) await client.quit()
	})
	return closeAfterFailedInitialization(async () => {
		await client.connect()
		return exposeLegacyAuthenticationState(
			manageAuthenticationState(
				await makeAuthStateFromStore(createRedisAuthStore(client, prefix, { ownership: 'borrowed' })),
				close
			)
		)
	}, close)
}

// ── structural types for the optional clients (no runtime dependency) ────
interface AuthRecord {
	key: string
	value: string
}

interface MongoCursorLike {
	toArray: () => Promise<AuthRecord[]>
}

interface MongoCollectionLike {
	findOne: (query: unknown) => Promise<AuthRecord | null>
	find: (query?: unknown, projection?: unknown) => MongoCursorLike
	replaceOne: (query: unknown, doc: unknown, options?: unknown) => Promise<unknown>
	deleteOne: (query: unknown) => Promise<unknown>
	deleteMany: (query?: unknown) => Promise<unknown>
}

interface MongoClientLike {
	connect: () => Promise<void>
	db: (name: string) => { collection: (name: string) => unknown }
	close: () => Promise<void>
}

type RedisCreateClientOptions = {
	url?: string
	RESP?: 2 | 3
	commandOptions?: { timeout?: number }
}

interface RedisClientLike {
	isOpen?: boolean
	connect: () => Promise<void>
	get: (key: string) => Promise<string | null>
	mGet: (keys: string[]) => Promise<(string | null)[]>
	set: (key: string, value: string) => Promise<unknown>
	del: (keys: string[]) => Promise<number>
	scan?: (cursor: string, options?: { MATCH?: string; COUNT?: number }) => Promise<{ cursor: string; keys: string[] }>
	unlink?: (keys: string[]) => Promise<number>
	keys: (pattern: string) => Promise<string[]>
	quit: () => Promise<void>
}

export {
	createPostgreSQLAuthStore,
	usePostgreSQLAuthState,
	type PostgresClientLike,
	type PostgreSQLAuthOptions
} from './auth/postgres-auth'

export interface SafeSaveCredsOptions {
	maxRetries?: number
	delayMs?: number
	onError?: (error: unknown) => void
}

export const createSafeSaveCreds = (
	saveCreds: () => Promise<void>,
	options: SafeSaveCredsOptions = {}
): (() => Promise<void>) => {
	const maxRetries = options.maxRetries ?? 3
	const delayMs = options.delayMs ?? 200
	let pending: Promise<void> | null = null

	const run = async () => {
		let attempt = 0
		let lastError: unknown
		while (attempt <= maxRetries) {
			try {
				await saveCreds()
				return
			} catch (error) {
				lastError = error
				if (attempt === maxRetries) break
				await new Promise(resolve => setTimeout(resolve, delayMs * Math.pow(2, attempt)))
				attempt++
			}
		}
		try {
			options.onError?.(lastError)
		} catch {}
	}

	return () => {
		if (pending) return pending
		pending = run().finally(() => {
			pending = null
		})
		return pending
	}
}
