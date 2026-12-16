import { mkdtemp, mkdir, readFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { useMultiFileAuthState } from '../../../Utils/use-multi-file-auth-state'
import { makeAuthStateFromStore } from '../../../Utils/auth-store'
import { removeAuthDir } from '../../TestUtils/auth-files'

describe('keys.set fail-fast', () => {
	let dir: string
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'furina-keys-'))
	})
	afterEach(async () => {
		await removeAuthDir(dir)
	})

	it('file backend: propagates write failure and stops subsequent writes', async () => {
		const { state } = await useMultiFileAuthState(dir)
		await mkdir(join(dir, 'session-fail.json'))

		await expect(
			state.keys.set({ session: { ok: Buffer.from('x'), fail: Buffer.from('y') } })
		).rejects.toThrow()

		const got = await state.keys.get('session', ['ok'])
		expect(Buffer.from(got.ok as Uint8Array).toString()).toBe('x')

		await expect(readFile(join(dir, 'session-fail.json'), 'utf-8')).rejects.toThrow()
	}, 30_000)

	it('file backend: failure on first key prevents later key', async () => {
		const { state } = await useMultiFileAuthState(dir)
		await mkdir(join(dir, 'session-fail.json'))

		await expect(
			state.keys.set({ session: { fail: Buffer.from('y'), later: Buffer.from('z') } })
		).rejects.toThrow()

		const later = await state.keys.get('session', ['later'])
		expect(later.later).toBeNull()
	})

	it('store wrapper: propagates store.set failure during keys.set', async () => {
		const records = new Map<string, string>()
		const store = {
			backend: 'mock',
			get: async (k: string) => records.get(k) ?? null,
			getMany: async (ks: string[]) => Object.fromEntries(ks.filter(k => records.has(k)).map(k => [k, records.get(k)!])),
			set: async (k: string, v: string) => {
				if (k === 'session-b.json') throw new Error('boom')
				records.set(k, v)
			},
			remove: async (k: string) => { records.delete(k); return true },
			keys: async () => [...records.keys()]
		}
		const { state } = await makeAuthStateFromStore(store as any)

		await expect(
			state.keys.set({ session: { a: Buffer.from('x'), b: Buffer.from('y') } })
		).rejects.toThrow('boom')

		expect(records.has('session-a.json')).toBe(true)
		expect(records.has('session-b.json')).toBe(false)
	})
})
