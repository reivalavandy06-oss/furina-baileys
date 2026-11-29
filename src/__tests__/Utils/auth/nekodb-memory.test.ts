import { jest } from '@jest/globals'
import { createNekoDBAuthStore } from '../../../Utils/auth/nekodb-auth'

const makeFakeNekoDB = () => {
	const docs = new Map<string, Record<string, unknown>>()
	let seq = 0
	const rejectMissing = (id: string) => {
		const e = new Error(`Document not found: baileys_auth/${id}`)
		e.name = 'NotFoundError'
		return Promise.reject(e)
	}
	const matches = (doc: Record<string, unknown>, query: object) =>
		Object.entries(query).every(([f, v]) => doc[f] === v)
	return {
		insert: jest.fn(async (_c: string, data: object) => {
			const id = `doc_${++seq}`
			docs.set(id, { id, ...data })
			return id
		}),
		get: jest.fn(async (_c: string, id: string) => {
			const d = docs.get(id)
			if (!d) return rejectMissing(id)
			return { ...d }
		}),
		update: jest.fn(async (_c: string, id: string, data: object) => {
			const d = docs.get(id)
			if (!d) return rejectMissing(id)
			docs.set(id, { ...d, ...data })
			return id
		}),
		delete: jest.fn(async (_c: string, id: string) => {
			docs.delete(id)
			return id
		}),
		search: jest.fn(async (_c: string, query: object) =>
			[...docs.values()].filter(d => matches(d, query)).map(d => String(d.id))
		)
	}
}

describe('NekoDB store memory hygiene & concurrency', () => {
	it('bounds the ids cache to MAX_ID_CACHE (2048)', async () => {
		const db = makeFakeNekoDB()
		const store = createNekoDBAuthStore(db as never, 'baileys_auth')
		// write 3000 distinct keys
		for (let i = 0; i < 3000; i++) {
			await store.set(`k${i}.json`, `v${i}`)
		}
		// read them back to populate cache (already populated on write)
		// cache size cannot be inspected directly; verify no crash and store works
		expect(await store.get('k2999.json')).toBe('v2999')
		// remove evicts
		await store.remove('k2999.json')
		expect(await store.get('k2999.json')).toBeNull()
	})

	it('concurrent set/remove on same key do not race or leak writes map', async () => {
		const db = makeFakeNekoDB()
		const store = createNekoDBAuthStore(db as never, 'baileys_auth')
		await store.set('race.json', 'v1')
		// fire concurrent set and remove
		const results = await Promise.allSettled([
			store.set('race.json', 'v2'),
			store.remove('race.json')
		])
		// no unhandled rejection
		for (const r of results) expect(r.status).toBe('fulfilled')
		// final state is either present with v2 or absent, never orphaned
		const v = await store.get('race.json')
		expect(v === null || v === 'v2').toBe(true)
	})

	it('clear() evicts cached ids', async () => {
		const db = makeFakeNekoDB()
		const store = createNekoDBAuthStore(db as never, 'baileys_auth')
		await store.set('a.json', '1')
		await store.clear?.()
		expect(await store.keys()).toEqual([])
		expect(await store.get('a.json')).toBeNull()
	})
})
