import { jest } from '@jest/globals'
import { closeAuthState, usePostgreSQLAuthState } from '../../../Utils/auth-store'

type QueryResult = { rows: Array<Record<string, unknown>>; rowCount?: number | null }
type QueryCall = { text: string; params: unknown[] }

const makeClient = (options: { creds?: () => Promise<QueryResult>; end?: () => Promise<void> } = {}) => {
	const lockedKeys = new Set<string>()
	const calls: QueryCall[] = []

	const query = jest.fn(async (text: string, params: unknown[] = []): Promise<QueryResult> => {
		calls.push({ text, params })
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
		if (sql.startsWith('SELECT VALUE FROM')) {
			return options.creds ? await options.creds() : { rows: [], rowCount: 0 }
		}
		if (sql.startsWith('SELECT KEY, VALUE FROM')) return { rows: [], rowCount: 0 }
		if (sql.startsWith('SELECT KEY FROM')) return { rows: [], rowCount: 0 }
		return { rows: [], rowCount: 0 }
	})

	const end = jest.fn(options.end ?? (async () => undefined))

	return { query, end, calls, lockedKeys }
}

const unlockCalls = (calls: QueryCall[]) => calls.filter(call => call.text.toUpperCase().includes('PG_ADVISORY_UNLOCK'))

const causeOf = (error: Error): unknown => (error as Error & { cause?: unknown }).cause

describe('PostgreSQL lifecycle cleanup', () => {
	it('closes owned client when advisory lock fails without unlocking', async () => {
		const client = makeClient()
		client.lockedKeys.add('123')

		await expect(
			usePostgreSQLAuthState(client as never, {
				ownership: 'owned',
				lockSession: true,
				autoCreate: true,
				advisoryLockKey: 123n
			})
		).rejects.toThrow('PostgreSQL session lock is held by another process')

		expect(client.end).toHaveBeenCalledTimes(1)
		expect(unlockCalls(client.calls)).toHaveLength(0)
	})

	it('closes owned client when the lock query throws', async () => {
		const client = makeClient()
		client.query.mockImplementationOnce(async () => {
			throw new Error('lock query failed')
		})

		await expect(
			usePostgreSQLAuthState(client as never, {
				ownership: 'owned',
				lockSession: true,
				autoCreate: true
			})
		).rejects.toThrow('lock query failed')

		expect(client.end).toHaveBeenCalledTimes(1)
		expect(unlockCalls(client.calls)).toHaveLength(0)
	})

	it('closes owned client and unlocks when credentials are corrupt', async () => {
		const client = makeClient({
			creds: async () => ({ rows: [{ value: '{not-json' }], rowCount: 1 })
		})

		await expect(
			usePostgreSQLAuthState(client as never, {
				ownership: 'owned',
				lockSession: true,
				autoCreate: true,
				advisoryLockKey: 456n
			})
		).rejects.toThrow(/Stored authentication record is malformed/)

		expect(client.end).toHaveBeenCalledTimes(1)

		const lockCall = client.calls.find(call => call.text.toUpperCase().includes('PG_TRY_ADVISORY_LOCK'))
		const [unlockCall] = unlockCalls(client.calls)
		expect(lockCall).toBeDefined()
		expect(unlockCall).toBeDefined()
		expect(unlockCall!.params).toEqual(lockCall!.params)
	})

	it('closes owned client and unlocks on success', async () => {
		const client = makeClient()

		const auth = await usePostgreSQLAuthState(client, {
			ownership: 'owned',
			lockSession: true,
			autoCreate: true
		})

		expect(auth.state).toBeDefined()

		await closeAuthState(auth)

		expect(client.end).toHaveBeenCalledTimes(1)
		const lockCall = client.calls.find(call => call.text.toUpperCase().includes('PG_TRY_ADVISORY_LOCK'))
		const [unlockCall] = unlockCalls(client.calls)
		expect(lockCall).toBeDefined()
		expect(unlockCall).toBeDefined()
		expect(unlockCall!.params).toEqual(lockCall!.params)
	})

	it('preserves the credential error when cleanup also fails', async () => {
		const endError = new Error('end failed')
		const client = makeClient({
			creds: async () => ({ rows: [{ value: '{not-json' }], rowCount: 1 }),
			end: async () => {
				throw endError
			}
		})

		const failure = await usePostgreSQLAuthState(client as never, {
			ownership: 'owned',
			lockSession: true,
			autoCreate: true
		}).then(
			() => null,
			error => error
		)

		expect(failure).toBeInstanceOf(AggregateError)
		const aggregate = failure as AggregateError
		const cause = causeOf(aggregate)
		expect(cause).toBeInstanceOf(SyntaxError)
		expect((cause as Error).message).toMatch(/Stored authentication record is malformed/)
		expect(aggregate.errors).toHaveLength(2)
		expect(aggregate.errors[0]).toBe(cause)
		expect(aggregate.errors[1]).toBe(endError)
		expect(client.end).toHaveBeenCalledTimes(1)
	})

	it('preserves an invalid advisory key error when cleanup also fails', async () => {
		const endError = new Error('end failed')
		const client = makeClient({
			end: async () => {
				throw endError
			}
		})

		const failure = await usePostgreSQLAuthState(client as never, {
			ownership: 'owned',
			advisoryLockKey: 1.5
		}).then(
			() => null,
			error => error
		)

		expect(failure).toBeInstanceOf(AggregateError)
		const aggregate = failure as AggregateError
		expect((causeOf(aggregate) as Error).message).toBe('Invalid PostgreSQL advisory lock key')
		expect(aggregate.errors[1]).toBe(endError)
		expect(client.end).toHaveBeenCalledTimes(1)
		expect(client.calls).toHaveLength(0)
	})
})
