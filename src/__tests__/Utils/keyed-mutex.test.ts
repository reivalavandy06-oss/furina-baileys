import { describe, expect, it } from '@jest/globals'
import { makeKeyedMutex } from '../../Utils/make-mutex'

const deferred = () => {
	let resolve!: () => void
	const promise = new Promise<void>(r => {
		resolve = r
	})
	return { promise, resolve }
}

const tick = () => new Promise(r => setImmediate(r))

describe('makeKeyedMutex', () => {
	it('runs different keys concurrently and the same key in order', async () => {
		const m = makeKeyedMutex()
		const log: string[] = []
		const gate = deferred()
		const a1 = m.mutex('a', async () => {
			await gate.promise
			log.push('a1')
		})
		const a2 = m.mutex('a', () => {
			log.push('a2')
		})
		const b1 = m.mutex('b', () => {
			log.push('b1')
		})
		await b1
		expect(log).toEqual(['b1'])
		gate.resolve()
		await Promise.all([a1, a2])
		expect(log).toEqual(['b1', 'a1', 'a2'])
	})

	it('exclusive(task) waits for every earlier key and holds later keys', async () => {
		const m = makeKeyedMutex()
		const log: string[] = []
		const gate = deferred()
		const a = m.mutex('a', async () => {
			await gate.promise
			log.push('a')
		})
		const exclusive = m.exclusive(() => {
			log.push('exclusive')
			return 42
		})
		const b = m.mutex('b', () => {
			log.push('b')
		})
		await tick()
		// `exclusive` waits for `a`; `b` arrived after `exclusive` and waits for it.
		expect(log).toEqual([])
		gate.resolve()
		expect(await exclusive).toBe(42)
		await Promise.all([a, b])
		expect(log).toEqual(['a', 'exclusive', 'b'])
	})

	it('exclusive waits for multiple in-flight keys and releases under concurrent calls', async () => {
		const m = makeKeyedMutex()
		const log: string[] = []
		const gateA = deferred()
		const gateB = deferred()
		const a = m.mutex('a', async () => {
			await gateA.promise
			log.push('a')
		})
		const b = m.mutex('b', async () => {
			await gateB.promise
			log.push('b')
		})
		const first = m.exclusive(() => {
			log.push('exclusive-1')
		})
		const second = m.exclusive(() => {
			log.push('exclusive-2')
		})
		const c = m.mutex('c', () => {
			log.push('c')
		})
		await tick()
		expect(log).toEqual([])
		gateA.resolve()
		await tick()
		// `b` is still running, so neither exclusive call may start yet.
		expect(log).toEqual(['a'])
		gateB.resolve()
		await Promise.all([a, b, first, second, c])
		expect(log).toEqual(['a', 'b', 'exclusive-1', 'exclusive-2', 'c'])
	})

	it('releases the lock when a keyed task throws', async () => {
		const m = makeKeyedMutex()
		await expect(
			m.mutex('a', () => {
				throw new Error('boom')
			})
		).rejects.toThrow('boom')
		await expect(m.mutex('a', () => 'ok')).resolves.toBe('ok')
		await expect(m.mutex('a', () => Promise.reject(new Error('x')))).rejects.toThrow('x')
		await expect(m.mutex('a', () => 'ok')).resolves.toBe('ok')
	})

	it('releases the exclusive lock when the task throws', async () => {
		const m = makeKeyedMutex()
		await expect(
			m.exclusive(() => {
				throw new Error('exclusive boom')
			})
		).rejects.toThrow('exclusive boom')
		await expect(m.mutex('a', () => 'ok')).resolves.toBe('ok')
		await expect(m.exclusive(() => 'ok')).resolves.toBe('ok')
	})
})
