import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { acquireSessionLock, releaseSessionLock } from '../../../Utils/auth/file-io'

describe('file session lock', () => {
	let dir: string

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-lock-'))
	})

	afterEach(async () => {
		await releaseSessionLock(dir).catch(() => undefined)
		await rm(dir, { recursive: true, force: true })
	})

	it('acquires and releases cleanly', async () => {
		await acquireSessionLock(dir)
		await releaseSessionLock(dir)
	})

	it('blocks when lock is held by a live foreign pid', async () => {
		const foreignPid = process.ppid
		await writeFile(join(dir, '.session.lock'), `pid=${foreignPid}\ntoken=foreign\ntimestamp=${Date.now()}\n`, 'utf-8')
		await expect(acquireSessionLock(dir)).rejects.toThrow('locked by another process')
	})

	it('reclaims a stale lock from a dead pid', async () => {
		await writeFile(join(dir, '.session.lock'), `pid=999999999\ntoken=stale\ntimestamp=0\n`, 'utf-8')
		await expect(acquireSessionLock(dir)).resolves.toBeUndefined()
		await releaseSessionLock(dir)
	})

	it('does not remove a lock whose token does not match', async () => {
		await acquireSessionLock(dir)
		await writeFile(join(dir, '.session.lock'), `pid=${process.pid}\ntoken=foreign-token\ntimestamp=${Date.now()}\n`, 'utf-8')
		await releaseSessionLock(dir)
		await expect(readFile(join(dir, '.session.lock'), 'utf-8')).resolves.toContain('foreign-token')
	})

	it('reclaims and acquires when the same process already holds a stale token', async () => {
		await acquireSessionLock(dir)
		await acquireSessionLock(dir)
		await releaseSessionLock(dir)
	})
})
