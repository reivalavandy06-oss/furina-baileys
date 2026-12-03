import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { createFileAuthStore } from '../../../Utils/auth-store'
import { useMultiFileAuthState } from '../../../Utils/use-multi-file-auth-state'

const exists = (path: string) =>
	stat(path).then(
		() => true,
		() => false
	)

describe('file session lock ordering', () => {
	let dir: string

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-lock-order-'))
	})

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true })
	})

	const foreignLock = `pid=${process.ppid}\ntoken=foreign-lock\ntimestamp=${Date.now()}\n`

	const seedLockedFolder = async () => {
		await writeFile(join(dir, '.session.lock'), foreignLock, 'utf-8')
		await writeFile(join(dir, 'creds.json.tmp'), 'half', 'utf-8')
		await writeFile(join(dir, 'session-1.json.tmp'), 'half', 'utf-8')
		for (let index = 0; index < 5; index++) {
			await writeFile(join(dir, `creds.json.corrupt-${1000 + index}-${index}`), 'corrupt', 'utf-8')
		}
	}

	const expectLockedFolderUntouched = async () => {
		expect(await readFile(join(dir, '.session.lock'), 'utf-8')).toBe(foreignLock)
		expect(await exists(join(dir, 'creds.json.tmp'))).toBe(true)
		expect(await exists(join(dir, 'session-1.json.tmp'))).toBe(true)
		expect((await readdir(dir)).filter(name => name.includes('.corrupt-'))).toHaveLength(5)
	}

	it('useMultiFileAuthState acquires the lock before sweeping or pruning', async () => {
		await seedLockedFolder()

		await expect(useMultiFileAuthState(dir, { lockSession: true, maxQuarantineFiles: 1 })).rejects.toThrow(
			'locked by another process'
		)

		await expectLockedFolderUntouched()
	})

	it('createFileAuthStore acquires the lock before sweeping or pruning', async () => {
		await seedLockedFolder()

		await expect(createFileAuthStore(dir, { lockSession: true, maxQuarantineFiles: 1 })).rejects.toThrow(
			'locked by another process'
		)

		await expectLockedFolderUntouched()
	})

	it('releases the session lock when startup fails after acquiring it', async () => {
		await writeFile(join(dir, 'creds.json'), '{"noiseKey":', 'utf-8')

		await expect(useMultiFileAuthState(dir, { lockSession: true })).rejects.toThrow(
			/Stored authentication record is malformed/
		)

		expect(await exists(join(dir, '.session.lock'))).toBe(false)
	})
})
