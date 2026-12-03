import { mkdtemp, readdir, rm, stat, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, it, afterEach } from '@jest/globals'
import { hardenSqliteAuthFile } from '../../../Utils/auth/sqlite-permissions'

describe('SQLite file permissions', () => {
	let dir: string
	afterEach(async () => {
		await rm(dir, { recursive: true, force: true })
	})

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-sqlite-perm-'))
	})

	it('sets 0o600 on main file and WAL/SHM sidecars', async () => {
		const main = join(dir, 'auth.db')
		const wal = join(dir, 'auth.db-wal')
		const shm = join(dir, 'auth.db-shm')

		await writeFile(main, 'x', { mode: 0o644 })
		await writeFile(wal, 'x', { mode: 0o644 })
		await writeFile(shm, 'x', { mode: 0o644 })

		await hardenSqliteAuthFile(main)

		const modeMain = (await stat(main)).mode & 0o777
		const modeWal = (await stat(wal)).mode & 0o777
		const modeShm = (await stat(shm)).mode & 0o777
		expect(modeMain).toBe(0o600)
		expect(modeWal).toBe(0o600)
		expect(modeShm).toBe(0o600)
	})

	it('does not throw when sidecar files are missing', async () => {
		const main = join(dir, 'auth.db')
		await writeFile(main, 'x', { mode: 0o644 })

		await expect(hardenSqliteAuthFile(main)).resolves.toBeUndefined()
		expect((await stat(main)).mode & 0o777).toBe(0o600)
	})

	it('skips :memory:', async () => {
		await expect(hardenSqliteAuthFile(':memory:')).resolves.toBeUndefined()
	})

	it('skips file: URI paths', async () => {
		await expect(hardenSqliteAuthFile('file::memory:')).resolves.toBeUndefined()
		await expect(hardenSqliteAuthFile('file:/tmp/test.db')).resolves.toBeUndefined()
	})

	it('lists directory without error when no sidecars exist', async () => {
		const main = join(dir, 'auth.db')
		await writeFile(main, 'x', { mode: 0o644 })

		await hardenSqliteAuthFile(main)
		const names = await readdir(dir)
		expect(names).toContain('auth.db')
	})
})
