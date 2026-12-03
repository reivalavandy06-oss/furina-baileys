import { jest } from '@jest/globals'
import { createPostgreSQLAuthStore, usePostgreSQLAuthState } from '../../../Utils/auth-store'

type QueryCall = { text: string; params?: unknown[] }

const makeClient = () => {
	const calls: QueryCall[] = []
	const query = jest.fn(async (text: string, params?: unknown[]) => {
		calls.push({ text, params })
		const sql = text.toUpperCase()
		if (sql.startsWith('SELECT VALUE FROM') || sql.startsWith('SELECT KEY, VALUE FROM')) {
			return { rows: [], rowCount: 0 }
		}
		return { rows: [], rowCount: 1 }
	})

	return { query, end: jest.fn(async () => undefined), calls }
}

describe('PostgreSQL schema identifiers', () => {
	it('uses schema-qualified identifiers for store queries', async () => {
		const client = makeClient()
		const store = createPostgreSQLAuthStore(client, { schema: 'private', table: 'furina_auth' })

		await store.set('creds.json', 'value')
		await store.get('creds.json')
		await store.remove('creds.json')

		const sql = client.calls.map(call => call.text)
		expect(sql[0]).toContain('INSERT INTO "private"."furina_auth"')
		expect(sql[1]).toContain('SELECT value FROM "private"."furina_auth"')
		expect(sql[2]).toContain('DELETE FROM "private"."furina_auth"')
	})

	it('uses the schema-qualified identifier for autoCreate', async () => {
		const client = makeClient()

		const auth = await usePostgreSQLAuthState(client, {
			schema: 'private',
			table: 'furina_auth',
			autoCreate: true,
			ownership: 'borrowed'
		})

		expect(auth.state).toBeDefined()
		expect(client.calls[0]?.text).toBe(
			'CREATE TABLE IF NOT EXISTS "private"."furina_auth" (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
		)
	})

	it('keeps a qualified table working without schema', async () => {
		const client = makeClient()
		const store = createPostgreSQLAuthStore(client, { table: 'private.furina_auth' })

		await store.get('creds.json')

		expect(client.calls[0]?.text).toContain('FROM "private"."furina_auth"')
	})

	it('rejects schema plus an already-qualified table', () => {
		const client = makeClient()

		expect(() =>
			createPostgreSQLAuthStore(client as never, {
				schema: 'private',
				table: 'private.furina_auth'
			})
		).toThrow(/PostgreSQL table identifier/i)
	})

	it('uses a PostgreSQL-specific error for malformed table identifiers', () => {
		const client = makeClient()

		expect(() => createPostgreSQLAuthStore(client as never, { table: 'bad;name' })).toThrow(
			/PostgreSQL table identifier/i
		)
	})
})
