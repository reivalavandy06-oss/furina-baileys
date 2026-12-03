// furina-baileys — auth/postgres-auth.ts
// Optional PostgreSQL auth state backend (pure JS, no native compilation).
//
// `pg` is an optional driver dependency, resolved through a dynamic import so a
// normal install never pulls it in. It is not declared as a peer dependency.
// The user may pass an already-connected `pg.Pool`/`pg.Client` (borrowed) or a
// connection config (owned).

import { Boom } from '@hapi/boom'
import type { AuthStore, AuthenticationState } from '../../Types'
import type { AuthRecoveryOptions } from './file-io'
import { makeCacheableSignalKeyStore } from '../auth-utils'
import { makeAuthStateFromStore } from '../auth-store'
import { quoteSQLiteIdentifier } from './sqlite-identifier'
import {
	closeAfterFailedInitialization,
	closeOnce,
	exposeLegacyAuthenticationState,
	manageAuthenticationState
} from './owned-resource'

const PG_SPECIFIER = 'pg'

const lazyLoad = async (specifier: string): Promise<Record<string, unknown>> => {
	try {
		return (await import(/* webpackIgnore: true */ specifier)) as Record<string, unknown>
	} catch {
		throw new Error('[furina-auth] driver opsional "pg" belum terpasang. Jalankan: npm install pg')
	}
}

export interface PostgresClientLike {
	query: (
		text: string,
		params?: unknown[]
	) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>
	end?: () => Promise<void>
}

export interface PostgreSQLAuthOptions extends AuthRecoveryOptions {
	table?: string
	schema?: string
	autoCreate?: boolean
	ownership?: 'owned' | 'borrowed'
	lockSession?: boolean
	advisoryLockKey?: number | bigint | string
	maxRetries?: number
	retryDelayMs?: number
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const isTransient = (error: unknown): boolean => {
	const code = (error as { code?: unknown })?.code
	if (typeof code === 'string') {
		if (code.startsWith('E') || code === '57P01' || code === '57P02' || code === '57P03') return true
	}
	const message = (error as { message?: unknown })?.message
	return typeof message === 'string' && /connection|timeout|ECONN/i.test(message)
}

const withRetry = async <T>(fn: () => Promise<T>, maxRetries: number, delayMs: number): Promise<T> => {
	let attempt = 0
	let lastError: unknown
	while (attempt <= maxRetries) {
		try {
			return await fn()
		} catch (error) {
			lastError = error
			if (attempt === maxRetries || !isTransient(error)) throw error
			await sleep(delayMs * Math.pow(2, attempt))
			attempt++
		}
	}
	throw lastError
}


const FNV_OFFSET_BASIS = 0xcbf29ce484222325n
const FNV_PRIME = 0x100000001b3n

export const derivePostgresAdvisoryLockKey = (input: string): bigint => {
	let hash = FNV_OFFSET_BASIS
	for (let i = 0; i < input.length; i++) {
		hash ^= BigInt(input.charCodeAt(i))
		hash = (hash * FNV_PRIME) & 0xffffffffffffffffn
	}
	return BigInt.asIntN(64, hash)
}

export const resolveAdvisoryLockKey = (
	options: PostgreSQLAuthOptions,
	table: string,
	schema?: string
): bigint => {
	const raw = options.advisoryLockKey
	if (raw === undefined) {
		const input = schema ? `${schema}.${table}` : table
		return derivePostgresAdvisoryLockKey(input)
	}
	if (typeof raw === 'string') return derivePostgresAdvisoryLockKey(raw)
	if (typeof raw === 'number') {
		if (!Number.isSafeInteger(raw)) {
			throw new Boom('Invalid PostgreSQL advisory lock key', { statusCode: 400 })
		}
		return BigInt(raw)
	}
	if (raw < -(2n ** 63n) || raw > (2n ** 63n) - 1n) {
		throw new Boom('Invalid PostgreSQL advisory lock key', { statusCode: 400 })
	}
	return raw
}

const quotePostgresIdentifier = (input: string): string => {
	try {
		return quoteSQLiteIdentifier(input)
	} catch (cause) {
		const error = new Boom('Malformed PostgreSQL table identifier', { statusCode: 400 })
		Object.defineProperty(error, 'cause', { value: cause })
		throw error
	}
}

const postgresTableIdentifier = (options: PostgreSQLAuthOptions): string => {
	const table = options.table ?? 'furina_auth'
	return quotePostgresIdentifier(options.schema ? `${options.schema}.${table}` : table)
}

export const createPostgreSQLAuthStore = (
	client: PostgresClientLike,
	options: PostgreSQLAuthOptions = {}
): AuthStore => {
	const table = postgresTableIdentifier(options)
	const maxRetries = options.maxRetries ?? 3
	const retryDelayMs = options.retryDelayMs ?? 100

	const query = (text: string, params?: unknown[]) =>
		withRetry(() => client.query(text, params), maxRetries, retryDelayMs)

	const store: AuthStore = {
		backend: 'postgresql',
		get: async key => {
			const res = await query(`SELECT value FROM ${table} WHERE key = $1`, [key])
			const row = res.rows[0]
			return row ? String(row.value) : null
		},
		getMany: async keys => {
			const out: Record<string, string> = {}
			if (keys.length === 0) return out
			const res = await query(`SELECT key, value FROM ${table} WHERE key = ANY($1::text[])`, [keys])
			for (const row of res.rows) out[String(row.key)] = String(row.value)
			return out
		},
		set: async (key, value) => {
			await query(
				`INSERT INTO ${table} (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
				[key, value]
			)
		},
		setMany: async entries => {
			for (const [key, value] of Object.entries(entries)) {
				await store.set(key, value)
			}
		},
		remove: async key => {
			const res = await query(`DELETE FROM ${table} WHERE key = $1`, [key])
			const count = typeof res.rowCount === 'number' ? res.rowCount : 0
			return count > 0
		},
		keys: async () => {
			const res = await query(`SELECT key FROM ${table}`)
			return res.rows.map(row => String(row.key))
		},
		clear: async () => {
			await query(`DELETE FROM ${table}`)
		},
		compareAndSet: async (key, expected, replacement) => {
			if (replacement === null) {
				const res = await query(`DELETE FROM ${table} WHERE key = $1 AND value = $2`, [key, expected])
				return (res.rowCount ?? 0) === 1
			}
			const res = await query(`UPDATE ${table} SET value = $1 WHERE key = $2 AND value = $3`, [
				replacement,
				key,
				expected
			])
			return (res.rowCount ?? 0) === 1
		},
		close:
			options.ownership === 'borrowed'
				? undefined
				: closeOnce(async () => {
						await client.end?.()
					})
	}

	return store
}

export const usePostgreSQLAuthState = async (
	configOrClient: unknown,
	options: PostgreSQLAuthOptions = {}
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> => {
	let client: PostgresClientLike
	let owned = false

	const candidate = configOrClient as PostgresClientLike
	if (candidate && typeof candidate.query === 'function') {
		client = candidate
		owned = options.ownership === 'owned'
	} else {
		const mod = await lazyLoad(PG_SPECIFIER)
		const Pool = mod['Pool'] as new (config: unknown) => PostgresClientLike
		client = new Pool(configOrClient)
		owned = true
	}

	let advisoryLocked = false
	let advisoryLockKey: bigint
	try {
		advisoryLockKey = resolveAdvisoryLockKey(
			options,
			options.table ?? 'furina_auth',
			options.schema
		)
	} catch (error) {
		if (owned && typeof client.end === 'function') {
			try {
				await client.end()
			} catch (cleanupError) {
				const aggregate = new AggregateError(
					[error, cleanupError],
					'Invalid PostgreSQL advisory lock key and resource cleanup failed'
				)
				Object.defineProperty(aggregate, 'cause', { value: error })
				throw aggregate
			}
		}
		throw error
	}
	const close = closeOnce(async () => {
		if (advisoryLocked) {
			await client.query('SELECT pg_advisory_unlock($1)', [advisoryLockKey.toString()]).catch(() => undefined)
		}
		if (owned && typeof client.end === 'function') await client.end()
	})

	const initialize = async () => {
		if (options.lockSession) {
			const res = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [advisoryLockKey.toString()])
			advisoryLocked = Boolean(res.rows?.[0]?.locked)
			if (!advisoryLocked) throw new Error('PostgreSQL session lock is held by another process')
		}
		if (options.autoCreate !== false) {
			const table = postgresTableIdentifier(options)
			await client.query(`CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
		}
		const store = createPostgreSQLAuthStore(client, { ...options, ownership: owned ? 'owned' : 'borrowed' })
		const managed = manageAuthenticationState(await makeAuthStateFromStore(store, options), close)
		const legacy = exposeLegacyAuthenticationState(managed)
		legacy.state.keys = makeCacheableSignalKeyStore(legacy.state.keys)
		return legacy
	}

	return closeAfterFailedInitialization(initialize, close)
}
