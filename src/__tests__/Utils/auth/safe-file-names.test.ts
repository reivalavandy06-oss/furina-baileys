import { mkdir, mkdtemp, readdir, stat } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { createFileAuthStore } from '../../../Utils/auth-store'
import { useMultiFileAuthState } from '../../../Utils/use-multi-file-auth-state'
import { removeAuthDir } from '../../TestUtils/auth-files'

const exists = (path: string) =>
	stat(path).then(
		() => true,
		() => false
	)

describe('safe auth file names', () => {
	let dir: string

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-safe-name-'))
	})

	afterEach(async () => {
		await removeAuthDir(dir)
	})

	it('maps backslashes in store keys to a safe file name', async () => {
		const store = await createFileAuthStore(dir)
		await store.set('session\\evil.json', 'value')

		expect(await store.get('session\\evil.json')).toBe('value')
		const names = await readdir(dir)
		expect(names).toContain('session__evil.json')
		expect(names.some(name => name.includes('\\'))).toBe(false)
	})

	it('maps the exact .. key to a safe file inside the folder', async () => {
		const store = await createFileAuthStore(dir)
		await store.set('..', 'value')

		expect(await store.get('..')).toBe('value')
		expect(await exists(join(dir, '__dotdot__'))).toBe(true)
	})

	it('maps backslashes in Signal keys through useMultiFileAuthState', async () => {
		const { state } = await useMultiFileAuthState(dir)
		await state.keys.set({ session: { 'a\\b': Buffer.from('x') } })

		expect(await exists(join(dir, 'session-a__b.json'))).toBe(true)
		const got = await state.keys.get('session', ['a\\b'])
		expect(Buffer.from(got['a\\b'] as Uint8Array).toString()).toBe('x')
	}, 30_000)

	it('keeps a traversal-looking key inside the auth folder', async () => {
		const folder = join(dir, 'auth')
		await mkdir(folder)
		const store = await createFileAuthStore(folder)
		const key = '..\\..\\escape.json'

		await store.set(key, 'value')

		const names = await readdir(folder)
		expect(names).toContain('..__..__escape.json')
		expect(names.some(name => name.includes('\\'))).toBe(false)
		expect(await exists(join(dir, 'escape.json'))).toBe(false)
		expect(await store.get(key)).toBe('value')
	})
})
