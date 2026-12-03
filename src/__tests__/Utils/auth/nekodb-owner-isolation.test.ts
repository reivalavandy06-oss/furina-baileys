import { jest } from '@jest/globals'
import { createNekoDBAuthStore } from '../../../Utils/auth/nekodb-auth'

describe('NekoDB owner isolation', () => {
	const makeFakeNekoDB = () => {
		const docs = new Map<string, Record<string, unknown>>()
		let seq = 0

		return {
			docs,
			insert: jest.fn(async (_c: string, data: object) => {
				const id = `doc_${++seq}`
				docs.set(id, { id, ...data })
				return id
			}),
			get: jest.fn(async (_c: string, id: string) => {
				const d = docs.get(id)
				if (!d) {
					const e = new Error('Not found')
					e.name = 'NotFoundError'
					throw e
				}
				return { ...d }
			}),
			update: jest.fn(async (_c: string, id: string, data: object) => {
				const d = docs.get(id)
				if (!d) {
					const e = new Error('Not found')
					e.name = 'NotFoundError'
					throw e
				}
				docs.set(id, { ...d, ...data })
				return id
			}),
			delete: jest.fn(async (_c: string, id: string) => {
				docs.delete(id)
				return id
			}),
			search: jest.fn(async (_c: string, query: object) => {
				return [...docs.values()]
					.filter(d => Object.entries(query).every(([k, v]) => d[k] === v))
					.map(d => ({ id: d.id }))
			})
		}
	}

	it('does not read or update foreign documents without OWNER_MARK', async () => {
		const db = makeFakeNekoDB()
		// Foreign document with same key but no owner mark
		db.docs.set('foreign_1', { id: 'foreign_1', k: 'creds.json', value: 'foreign' })

		const store = createNekoDBAuthStore(db, 'baileys_auth')

		// set('creds.json', 'own') should not touch the foreign document
		await store.set('creds.json', 'own')

		const got = await store.get('creds.json')
		expect(got).toBe('own')

		const foreign = db.docs.get('foreign_1')
		expect(foreign).toBeDefined()
		expect((foreign as Record<string, unknown>).value).toBe('foreign')
		const ownerKeys = Object.keys(foreign as Record<string, unknown>).filter(k => k.startsWith('________furina'))
		expect(ownerKeys.length).toBe(0)
	})

	it('does not delete foreign documents when removing own key', async () => {
		const db = makeFakeNekoDB()
		db.docs.set('foreign_1', { id: 'foreign_1', k: 'creds.json', value: 'foreign' })

		const store = createNekoDBAuthStore(db, 'baileys_auth')
		await store.set('creds.json', 'own')

		const ownResult = await store.remove('creds.json')
		expect(ownResult).toBe(true)
		expect(await store.get('creds.json')).toBeNull()

		expect(db.docs.has('foreign_1')).toBe(true)
	})

	it('resolveId calls search with OWNER_MARK', async () => {
		const db = makeFakeNekoDB()
		const store = createNekoDBAuthStore(db, 'baileys_auth')

		await store.set('session-xyz', 'value')

		const searchCalls = (db.search as jest.Mock).mock.calls
		expect(searchCalls.length).toBeGreaterThan(0)
		const lastCall = searchCalls.at(-1)
		expect(lastCall).toBeDefined()
		const query = lastCall![1] as Record<string, unknown>
		const ownerKey = Object.keys(query).find(k => k.startsWith('________furina'))
		expect(ownerKey).toBeDefined()
		expect(query[ownerKey!]).toBe(true)
		expect(query.k).toBe('session-xyz')
	})
})
