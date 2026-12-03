import { mkdir, mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { createFileAuthStore } from '../../../Utils/auth-store'

describe('file store remove', () => {
	let dir: string

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-remove-'))
	})

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true })
	})

	it('returns false only when the record is missing', async () => {
		const store = await createFileAuthStore(dir)

		expect(await store.remove('missing.json')).toBe(false)

		await store.set('session-1.json', 'value')
		expect(await store.remove('session-1.json')).toBe(true)
		expect(await store.remove('session-1.json')).toBe(false)
	})

	it('propagates filesystem errors other than ENOENT', async () => {
		const store = await createFileAuthStore(dir)
		await mkdir(join(dir, 'session-dir.json'))

		const error = await store.remove('session-dir.json').then(
			() => null,
			cause => cause
		)

		expect(error).not.toBeNull()
		expect(['EISDIR', 'EPERM']).toContain((error as NodeJS.ErrnoException).code)
	})
})
