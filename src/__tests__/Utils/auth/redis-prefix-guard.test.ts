import { jest } from '@jest/globals'
import { createRedisAuthStore } from '../../../Utils/auth-store'

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const globToRegExp = (pattern: string): RegExp => {
	let source = '^'
	for (let index = 0; index < pattern.length; index++) {
		const char = pattern[index]!
		if (char === '\\') {
			source += escapeRegExp(pattern[++index] ?? '\\')
		} else if (char === '*') {
			source += '.*'
		} else if (char === '?') {
			source += '.'
		} else {
			source += escapeRegExp(char)
		}
	}
	return new RegExp(`${source}$`)
}

const makeRedisClient = (seed: Record<string, string> = {}, withUnlink = true) => {
	const rows = new Map(Object.entries(seed))
	const matching = (pattern: string) => {
		const matcher = globToRegExp(pattern)
		return [...rows.keys()].filter(key => matcher.test(key))
	}
	const remove = async (keys: string[]) => {
		let removed = 0
		for (const key of keys) if (rows.delete(key)) removed++
		return removed
	}
	const del = jest.fn(remove)
	const unlink = jest.fn(remove)
	const client: Record<string, unknown> = {
		isOpen: true,
		connect: jest.fn(async () => undefined),
		get: jest.fn(async (key: string) => rows.get(key) ?? null),
		mGet: jest.fn(async (keys: string[]) => keys.map(key => rows.get(key) ?? null)),
		set: jest.fn(async (key: string, value: string) => {
			rows.set(key, value)
			return 'OK'
		}),
		del,
		scan: jest.fn(async (cursor: string, options?: { MATCH?: string; COUNT?: number }) => {
			const matched = matching(options?.MATCH ?? '*')
			const start = Number.parseInt(cursor, 10) || 0
			const page = matched.slice(start, start + (options?.COUNT ?? 10))
			const next = start + page.length
			return { cursor: next >= matched.length ? '0' : String(next), keys: page }
		}),
		keys: jest.fn(async (pattern: string) => matching(pattern)),
		quit: jest.fn(async () => undefined)
	}
	if (withUnlink) client.unlink = unlink

	return {
		rows,
		client: client as Record<string, jest.Mock>,
		keys: client.keys as jest.Mock,
		scan: client.scan as jest.Mock,
		del,
		unlink,
		quit: client.quit as jest.Mock
	}
}

describe('Redis prefix guard', () => {
	it('rejects empty prefix before touching the client', () => {
		const fake = makeRedisClient()
		const client = fake.client

		expect(() => createRedisAuthStore(client as never, '')).toThrow('Redis auth prefix must be a non-empty string')
		for (const method of ['connect', 'get', 'mGet', 'set', 'del', 'keys', 'scan', 'quit']) {
			expect(client[method]).not.toHaveBeenCalled()
		}
	})

	it('rejects non-string prefix before touching the client', () => {
		const fake = makeRedisClient()
		const client = fake.client

		expect(() => createRedisAuthStore(client as never, null as never)).toThrow(
			'Redis auth prefix must be a non-empty string'
		)
		for (const method of ['connect', 'get', 'mGet', 'set', 'del', 'keys', 'scan', 'quit']) {
			expect(client[method]).not.toHaveBeenCalled()
		}
	})

	it('escapes glob characters in keys() and clear()', async () => {
		const fake = makeRedisClient({
			'tenant*:own': 'own',
			'tenantX:foreign': 'foreign',
			'unrelated': 'unrelated'
		})

		// The fake implements Redis globbing, not a literal startsWith filter.
		expect(await fake.keys('tenant*:*')).toEqual(expect.arrayContaining(['tenant*:own', 'tenantX:foreign']))
		fake.keys.mockClear()

		const store = createRedisAuthStore(fake.client as never, 'tenant*:')

		expect(await store.keys()).toEqual(['own'])
		expect(fake.keys).toHaveBeenCalledWith('tenant\\*:*')

		await store.clear?.()

		expect(fake.scan).toHaveBeenCalledWith('0', { MATCH: 'tenant\\*:*', COUNT: 100 })
		expect(fake.unlink).toHaveBeenCalledTimes(1)
		expect(fake.unlink).toHaveBeenCalledWith(['tenant*:own'])
		expect(fake.del).not.toHaveBeenCalled()
		expect([...fake.rows.keys()].sort()).toEqual(['tenantX:foreign', 'unrelated'])
	})

	it.each([
		['tenant*:', 'tenant\\*:*'],
		['tenant?:', 'tenant\\?:*'],
		['tenant[1]:', 'tenant\\[1\\]:*'],
		['tenant]x:', 'tenant\\]x:*'],
		['tenant\\x:', 'tenant\\\\x:*']
	])('escapes Redis glob metacharacters in %s', async (prefix, expectedPattern) => {
		const fake = makeRedisClient()
		const store = createRedisAuthStore(fake.client as never, prefix)

		await store.keys()

		expect(fake.keys).toHaveBeenCalledWith(expectedPattern)
	})

	it('clear() returns without a delete call when the store is empty', async () => {
		const fake = makeRedisClient({ 'other:key': 'value' })
		const store = createRedisAuthStore(fake.client as never, 'tenant:')

		await expect(store.clear?.()).resolves.toBeUndefined()

		expect(store.clear).toBeDefined()
		expect(fake.del).not.toHaveBeenCalled()
		expect(fake.unlink).not.toHaveBeenCalled()
	})

	it('falls back to escaped keys() and del when scan/unlink are unavailable', async () => {
		const fake = makeRedisClient(
			{
				'tenant*:own': 'own',
				'tenantX:foreign': 'foreign'
			},
			false
		)
		delete fake.client.scan
		const store = createRedisAuthStore(fake.client as never, 'tenant*:')

		await store.clear?.()

		expect(fake.keys).toHaveBeenCalledWith('tenant\\*:*')
		expect(fake.del).toHaveBeenCalledWith(['tenant*:own'])
		expect([...fake.rows.keys()]).toEqual(['tenantX:foreign'])
	})

	it('deletes in batches of at most 100 keys', async () => {
		const seed: Record<string, string> = { 'foreign:key': 'foreign' }
		for (let index = 0; index < 205; index++) {
			seed[`tenant:key-${index}`] = String(index)
		}
		const fake = makeRedisClient(seed)
		const store = createRedisAuthStore(fake.client as never, 'tenant:')

		await store.clear?.()

		expect(fake.unlink).toHaveBeenCalledTimes(3)
		expect(fake.unlink.mock.calls.map(call => call[0].length)).toEqual([100, 100, 5])
		expect([...fake.rows.keys()]).toEqual(['foreign:key'])
	})

	it('keeps a no-op close for borrowed clients', async () => {
		const fake = makeRedisClient()
		const store = createRedisAuthStore(fake.client as never, 'tenant:', { ownership: 'borrowed' })

		expect(typeof store.close).toBe('function')
		await store.close?.()

		expect(fake.quit).not.toHaveBeenCalled()
	})

	it('closes an owned client exactly once across repeated close calls', async () => {
		const fake = makeRedisClient()
		const store = createRedisAuthStore(fake.client as never, 'tenant:')

		await Promise.all([store.close?.(), store.close?.()])

		expect(fake.quit).toHaveBeenCalledTimes(1)
	})

	it('works with a valid prefix', async () => {
		const fake = makeRedisClient()
		const store = createRedisAuthStore(fake.client as never, 'tenant:')
		await store.set('session-1', 'value1')
		await store.set('session-2', 'value2')

		const keys = await store.keys()
		expect(keys.sort()).toEqual(['session-1', 'session-2'])

		const val = await store.get('session-1')
		expect(val).toBe('value1')

		await store.remove('session-1')
		expect(await store.get('session-1')).toBeNull()
		expect(await store.get('session-2')).toBe('value2')
	})
})
