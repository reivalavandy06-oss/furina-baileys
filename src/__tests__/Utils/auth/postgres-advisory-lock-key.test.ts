import { jest } from '@jest/globals'
import { closeAuthState, usePostgreSQLAuthState } from '../../../Utils/auth-store'
import { derivePostgresAdvisoryLockKey, resolveAdvisoryLockKey } from '../../../Utils/auth/postgres-auth'

const makeLockClient = () => {
	const lockedKeys = new Set<string>()

	return {
		query: jest.fn(async (text: string, params: unknown[] = []) => {
			const sql = text.toUpperCase()
			if (sql.includes('PG_TRY_ADVISORY_LOCK')) {
				const key = String(params[0])
				if (lockedKeys.has(key)) return { rows: [{ locked: false }], rowCount: 1 }
				lockedKeys.add(key)
				return { rows: [{ locked: true }], rowCount: 1 }
			}
			if (sql.includes('PG_ADVISORY_UNLOCK')) {
				lockedKeys.delete(String(params[0]))
				return { rows: [{ unlocked: true }], rowCount: 1 }
			}
			if (sql.startsWith('CREATE TABLE')) return { rows: [], rowCount: 0 }
			if (sql.startsWith('SELECT VALUE FROM') || sql.startsWith('SELECT KEY, VALUE FROM')) return { rows: [], rowCount: 0 }
			if (sql.startsWith('SELECT KEY FROM')) return { rows: [], rowCount: 0 }
			return { rows: [], rowCount: 0 }
		}),
		end: jest.fn(async () => undefined)
	}
}

describe('PostgreSQL advisory lock key', () => {
	it('derives a stable signed 64-bit key from the table name', () => {
		const first = derivePostgresAdvisoryLockKey('furina_auth')
		const second = derivePostgresAdvisoryLockKey('furina_auth')
		const other = derivePostgresAdvisoryLockKey('other_table')

		expect(first).toBe(second)
		expect(first).not.toBe(other)
		expect(typeof first).toBe('bigint')
		expect(first >= -(2n ** 63n) && first < 2n ** 63n).toBe(true)
	})

	it('derives different default keys when schema differs', () => {
		const a = resolveAdvisoryLockKey({ table: 'furina_auth', schema: 'public' }, 'furina_auth', 'public')
		const b = resolveAdvisoryLockKey({ table: 'furina_auth', schema: 'private' }, 'furina_auth', 'private')
		const c = resolveAdvisoryLockKey({ table: 'furina_auth' }, 'furina_auth')

		expect(a).not.toBe(b)
		expect(c).toBe(derivePostgresAdvisoryLockKey('furina_auth'))
	})

	it('does not block a different table while the first lock is held', async () => {
		const client = makeLockClient()

		const first = await usePostgreSQLAuthState(client as never, {
			table: 'table_a',
			lockSession: true,
			autoCreate: true
		})

		const second = await usePostgreSQLAuthState(client as never, {
			table: 'table_b',
			lockSession: true,
			autoCreate: true
		})

		expect(first.state).toBeDefined()
		expect(second.state).toBeDefined()

		await closeAuthState(first)
		await closeAuthState(second)
	})

	it('uses the same derived key for the same table', () => {
		const firstKey = derivePostgresAdvisoryLockKey('same_table')
		const secondKey = derivePostgresAdvisoryLockKey('same_table')
		expect(firstKey).toBe(secondKey)
	})

	it('blocks a second session for the same table until the first is closed', async () => {
		const client = makeLockClient()

		const first = await usePostgreSQLAuthState(client as never, {
			table: 'same_table',
			lockSession: true,
			autoCreate: true
		})

		await expect(
			usePostgreSQLAuthState(client as never, {
				table: 'same_table',
				lockSession: true,
				autoCreate: true
			})
		).rejects.toThrow('PostgreSQL session lock is held by another process')

		await closeAuthState(first)
	})

	it('rejects bigint advisory lock keys outside signed 64-bit range', () => {
		expect(() => resolveAdvisoryLockKey({ advisoryLockKey: 2n ** 63n }, 't')).toThrow('Invalid PostgreSQL advisory lock key')
		expect(() => resolveAdvisoryLockKey({ advisoryLockKey: -(2n ** 63n) - 1n }, 't')).toThrow('Invalid PostgreSQL advisory lock key')
		expect(resolveAdvisoryLockKey({ advisoryLockKey: 2n ** 63n - 1n }, 't')).toBe(2n ** 63n - 1n)
		expect(resolveAdvisoryLockKey({ advisoryLockKey: -(2n ** 63n) }, 't')).toBe(-(2n ** 63n))
	})

	it('calls end() on an owned client when advisoryLockKey is invalid', async () => {
		const client = makeLockClient()
		await expect(
			usePostgreSQLAuthState(client as never, {
				ownership: 'owned',
				advisoryLockKey: 2n ** 63n,
				autoCreate: true
			})
		).rejects.toThrow('Invalid PostgreSQL advisory lock key')
		expect(client.end).toHaveBeenCalled()
	})
})
