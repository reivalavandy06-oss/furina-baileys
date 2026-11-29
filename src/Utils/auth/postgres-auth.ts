// furina-baileys — auth/postgres-auth.ts
// Optional PostgreSQL auth state backend (pure JS, no native compilation).
//
// `pg` is an OPTIONAL peer dependency, resolved through a dynamic import so a
// normal install never pulls it in. The user may pass an already-connected
// `pg.Pool`/`pg.Client` (borrowed) or a connection config (owned).

import type { AuthStore, AuthenticationState } from '../../Types'
import type { AuthRecoveryOptions } from './file-io'
import { makeCacheableSignalKeyStore } from '../auth-utils'
import { makeAuthStateFromStore } from '../auth-store'
import { quoteSQLiteIdentifier as quotePostgresIdentifier } from './sqlite-identifier'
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
		throw new Error('[furina-auth] optional peer dependency "pg" tidak ditemukan. Jalankan: npm install pg')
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

export const createPostgreSQLAuthStore = (
	client: PostgresClientLike,
	options: PostgreSQLAuthOptions = {}
): AuthStore => {
	const table = quotePostgresIdentifier(options.table ?? 'furina_auth')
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

	const close = closeOnce(async () => {
		if (advisoryLocked) await client.query('SELECT pg_advisory_unlock($1)', [42]).catch(() => undefined)
		if (owned) await client.end?.()
	})

	let advisoryLocked = false
	if (options.lockSession) {
		const res = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [42])
		advisoryLocked = Boolean(res.rows?.[0]?.locked)
		if (!advisoryLocked) throw new Error('PostgreSQL session lock is held by another process')
	}

	const init = async () => {
		if (options.autoCreate !== false) {
			const table = quotePostgresIdentifier(options.table ?? 'furina_auth')
			await client.query(`CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
		}
	}

	try {
		await closeAfterFailedInitialization(async () => {
			await init()
			return true
		}, close)
	} catch (error) {
		throw error
	}

	const store = createPostgreSQLAuthStore(client, { ...options, ownership: owned ? 'owned' : 'borrowed' })
	const managed = manageAuthenticationState(await makeAuthStateFromStore(store, options), close)
	const legacy = exposeLegacyAuthenticationState(managed)
	const state = legacy.state
	state.keys = makeCacheableSignalKeyStore(state.keys)

	return { state, saveCreds: legacy.saveCreds }
}
