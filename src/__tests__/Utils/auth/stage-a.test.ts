import assert from 'node:assert/strict'
import { jest } from '@jest/globals'
import { proto } from '../../../../WAProto/index.js'
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CREDS_KEY, createFileAuthStore, makeAuthStateFromStore } from '../../../Utils/auth-store'
import { initAuthCreds } from '../../../Utils/auth-utils'
import {
	atomicWriteFile,
	isAuthFileName,
	pendingFileLocks,
	readCredsFile,
	withFileLock,
	writeCredsFile,
	type RecoveryEvent
} from '../../../Utils/auth/file-io'
import { assertCredentialsShape } from '../../../Utils/auth/read-validation'
import { BufferJSON } from '../../../Utils/generics'
import { useMultiFileAuthState } from '../../../Utils/use-multi-file-auth-state'
import { removeAuthDir } from '../../TestUtils/auth-files'

const toJson = (value: unknown) => JSON.stringify(value, BufferJSON.replacer)
const credsJson = (registrationId: number) => toJson({ ...initAuthCreds(), registrationId })
const registrationOf = (raw: string) => (JSON.parse(raw) as { registrationId: number }).registrationId
const names = async (dir: string) => (await readdir(dir)).sort()
const exists = (path: string) =>
	stat(path).then(
		() => true,
		() => false
	)

let dir = ''
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'stage-a-'))
})
afterEach(async () => {
	await removeAuthDir(dir)
})

describe('withFileLock', () => {
	it('serialises tasks per file, keeps FIFO order and leaves no lock behind', async () => {
		let running = 0
		let maxRunning = 0
		const order: number[] = []

		await Promise.all(
			Array.from({ length: 40 }, (_, i) =>
				withFileLock('/virtual/a.json', async () => {
					running++
					maxRunning = Math.max(maxRunning, running)
					await new Promise(resolve => setImmediate(resolve))
					order.push(i)
					running--
				})
			)
		)

		assert.equal(maxRunning, 1)
		expect(order).toEqual([...Array(40).keys()])
		assert.equal(pendingFileLocks(), 0)
	})

	it('a failing task does not wedge the queue', async () => {
		const failing = withFileLock('/virtual/b.json', async () => {
			throw new Error('boom')
		})
		const next = withFileLock('/virtual/b.json', async () => 'ok')

		await assert.rejects(failing, { message: 'boom' })
		assert.equal(await next, 'ok')
		assert.equal(pendingFileLocks(), 0)
	})

	it('a file and its .bak / .tmp / .corrupt siblings share one lock', async () => {
		let release: () => void = () => undefined
		const gate = new Promise<void>(resolve => {
			release = resolve
		})
		const events: string[] = []

		const first = withFileLock('/virtual/creds.json', async () => {
			events.push('first:start')
			await gate
			events.push('first:end')
		})
		const second = withFileLock('/virtual/creds.json.bak', async () => {
			events.push('second:start')
		})

		await new Promise(resolve => setTimeout(resolve, 20))
		expect(events).toEqual(['first:start'])
		release()
		await Promise.all([first, second])
		expect(events).toEqual(['first:start', 'first:end', 'second:start'])
		assert.equal(pendingFileLocks(), 0)
	})

	it('does not grow with the number of distinct files', async () => {
		for (let i = 0; i < 5000; i++) await withFileLock(`/virtual/session-${i}.json`, async () => undefined)
		assert.equal(pendingFileLocks(), 0)
	})
})

describe('atomicWriteFile', () => {
	it('replaces the file, leaves no .tmp and restricts permissions', async () => {
		const file = join(dir, 'a.json')
		await atomicWriteFile(file, 'one')
		await atomicWriteFile(file, 'two')

		assert.equal(await readFile(file, 'utf-8'), 'two')
		expect(await names(dir)).toEqual(['a.json'])
		if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
	})

	it('cleans up its temp file when the final rename fails', async () => {
		const target = join(dir, 'blocked.json')
		await mkdir(target)
		await writeFile(join(target, 'child'), 'x')

		await assert.rejects(atomicWriteFile(target, 'data'))
		assert.equal(await exists(`${target}.tmp`), false)
	})
})

describe('credentials: backup rotation and auto-restore', () => {
	it('a missing creds.json means a new session (null)', async () => {
		assert.equal(await readCredsFile(join(dir, 'creds.json')), null)
	})

	it('restores a missing primary from a valid backup and keeps the backup', async () => {
		const file = join(dir, 'creds.json')
		const backup = credsJson(5)
		await writeFile(`${file}.bak`, backup)

		const events: RecoveryEvent[] = []
		const loaded = await readCredsFile(file, { onRecovery: event => events.push(event) })

		assert.equal((loaded?.value as { registrationId: number }).registrationId, 5)
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 5)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), backup)
		assert.equal(events.length, 1)
		assert.equal(events[0]?.type, 'creds-restored-from-backup')
		assert.equal(events[0]?.quarantinedTo, null)
		assert.match((events[0]?.reason as Error).message, /missing/i)
	})

	it.each(['{}', 'garbage'])(
		'rejects a missing primary with an invalid backup instead of starting a new session (%s)',
		async invalid => {
			const file = join(dir, 'creds.json')
			await writeFile(`${file}.bak`, invalid)

			await assert.rejects(readCredsFile(file), { message: /backup is malformed/i })
			assert.equal(await exists(file), false)
			assert.equal(await readFile(`${file}.bak`, 'utf-8'), invalid)
		}
	)

	it('creates both primary and backup on the first save', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))

		assert.equal(registrationOf(await readFile(file, 'utf-8')), 1)
		assert.equal(registrationOf(await readFile(`${file}.bak`, 'utf-8')), 1)
	})

	it('rotates the previous valid creds into .bak', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		assert.equal(registrationOf(await readFile(`${file}.bak`, 'utf-8')), 1)

		await writeCredsFile(file, credsJson(2))
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 2)
		assert.equal(registrationOf(await readFile(`${file}.bak`, 'utf-8')), 1)
	}, 30_000)

	it('repairs a missing backup from a valid primary on read without a recovery event', async () => {
		const file = join(dir, 'creds.json')
		const primary = credsJson(4)
		await writeFile(file, primary)

		const events: RecoveryEvent[] = []
		const loaded = await readCredsFile(file, { onRecovery: event => events.push(event) })

		assert.equal((loaded?.value as { registrationId: number }).registrationId, 4)
		assert.equal(await readFile(file, 'utf-8'), primary)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), primary)
		assert.equal(events.length, 0)
	})

	it.each(['{}', 'garbage'])(
		'replaces an invalid backup from a valid primary on read (%s)',
		async invalid => {
			const file = join(dir, 'creds.json')
			const primary = credsJson(4)
			await writeFile(file, primary)
			await writeFile(`${file}.bak`, invalid)

			const loaded = await readCredsFile(file)

			assert.equal((loaded?.value as { registrationId: number }).registrationId, 4)
			assert.equal(await readFile(file, 'utf-8'), primary)
			assert.equal(await readFile(`${file}.bak`, 'utf-8'), primary)
		},
		30_000
	)

	it('does not overwrite a valid backup that differs from the primary', async () => {
		const file = join(dir, 'creds.json')
		const primary = credsJson(2)
		const backup = credsJson(1)
		await writeFile(file, primary)
		await writeFile(`${file}.bak`, backup)

		const loaded = await readCredsFile(file)

		assert.equal((loaded?.value as { registrationId: number }).registrationId, 2)
		assert.equal(await readFile(file, 'utf-8'), primary)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), backup)
	})

	it('repairs a missing backup on an identical write without changing the primary', async () => {
		const file = join(dir, 'creds.json')
		const primary = credsJson(6)
		await writeFile(file, primary)

		await writeCredsFile(file, primary)

		assert.equal(await readFile(file, 'utf-8'), primary)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), primary)
	})

	it('repairs an invalid backup on an identical write without changing the primary', async () => {
		const file = join(dir, 'creds.json')
		const primary = credsJson(6)
		await writeFile(file, primary)
		await writeFile(`${file}.bak`, '{}')

		await writeCredsFile(file, primary)

		assert.equal(await readFile(file, 'utf-8'), primary)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), primary)
	})

	it('an identical write is a no-op', async () => {
		const file = join(dir, 'creds.json')
		const same = credsJson(7)
		await writeCredsFile(file, same)

		const primary = await readFile(file, 'utf-8')
		const backup = await readFile(`${file}.bak`, 'utf-8')
		await writeCredsFile(file, same)

		assert.equal(await readFile(file, 'utf-8'), primary)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), backup)
	})

	it('restores a truncated creds.json from the backup, keeps a corrupt copy and fires the event', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		await writeCredsFile(file, credsJson(2))
		const good = await readFile(file, 'utf-8')
		const truncated = good.slice(0, Math.floor(good.length / 2))
		await writeFile(file, truncated)

		const events: RecoveryEvent[] = []
		const loaded = await readCredsFile(file, { onRecovery: event => events.push(event) })

		assert.equal((loaded?.value as { registrationId: number }).registrationId, 1)
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 1)
		assert.equal(events.length, 1)
		assert.equal(events[0]?.type, 'creds-restored-from-backup')
		const copy = events[0]?.quarantinedTo
		assert.ok(copy && (await readFile(copy, 'utf-8')) === truncated)

		const again: RecoveryEvent[] = []
		await readCredsFile(file, { onRecovery: event => again.push(event) })
		assert.equal(again.length, 0)
	})

	it('restores from the backup when creds.json is empty', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		await writeCredsFile(file, credsJson(2))
		await writeFile(file, '')

		const loaded = await readCredsFile(file)
		assert.equal((loaded?.value as { registrationId: number }).registrationId, 1)
	})

	it('treats valid JSON with missing required fields as corrupt', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		await writeCredsFile(file, credsJson(2))
		await writeFile(file, '{}')

		const loaded = await readCredsFile(file)
		assert.equal((loaded?.value as { registrationId: number }).registrationId, 1)
	})

	it('throws (and never substitutes fresh creds) when there is no valid backup', async () => {
		const file = join(dir, 'creds.json')
		await writeFile(file, '{"noiseKey":')

		await assert.rejects(readCredsFile(file), { name: 'SyntaxError', message: 'Stored authentication record is malformed' })
		assert.equal(await readFile(file, 'utf-8'), '{"noiseKey":')

		await writeFile(file, '{}')
		await assert.rejects(readCredsFile(file), { message: /incomplete \(noiseKey, signedIdentityKey, registrationId\)/ })
	})

	it('throws when both the primary and the backup are corrupt', async () => {
		const file = join(dir, 'creds.json')
		await writeFile(file, 'garbage')
		await writeFile(`${file}.bak`, '{}')
		await assert.rejects(readCredsFile(file), { name: 'SyntaxError' })
	})

	it('never overwrites a good backup with a corrupt primary', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		await writeCredsFile(file, credsJson(2))
		await writeFile(file, 'garbage')

		await writeCredsFile(file, credsJson(3))
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 3)
		assert.equal(registrationOf(await readFile(`${file}.bak`, 'utf-8')), 1)
	})

	it('refuses to persist creds that could not be loaded back', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))

		await assert.rejects(writeCredsFile(file, '{"registrationId":5}'), { message: /incomplete/ })
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 1)
	})

	it('keeps a valid backup when a new session is written over a missing primary', async () => {
		const file = join(dir, 'creds.json')
		const backup = credsJson(99)
		await writeFile(`${file}.bak`, backup)

		await writeCredsFile(file, credsJson(1))
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 1)
		assert.equal(await readFile(`${file}.bak`, 'utf-8'), backup)
	})

	it('replaces an invalid backup when a new session is written over a missing primary', async () => {
		const file = join(dir, 'creds.json')
		await writeFile(`${file}.bak`, '{}')

		await writeCredsFile(file, credsJson(1))
		assert.equal(registrationOf(await readFile(file, 'utf-8')), 1)
		assert.equal(registrationOf(await readFile(`${file}.bak`, 'utf-8')), 1)
	})

	it('accepts pre-pairing creds (no me/account) and unknown extra fields', async () => {
		const file = join(dir, 'creds.json')
		const prePairing = { ...initAuthCreds(), someFutureField: { nested: true } }
		await writeCredsFile(file, toJson(prePairing))
		assert.ok(await readCredsFile(file))
	})

	it('a throwing recovery listener does not break the restore', async () => {
		const file = join(dir, 'creds.json')
		await writeCredsFile(file, credsJson(1))
		await writeCredsFile(file, credsJson(2))
		await writeFile(file, 'garbage')

		const loaded = await readCredsFile(file, {
			onRecovery: () => {
				throw new Error('listener bug')
			}
		})
		assert.ok(loaded)
	})
})

describe('assertCredentialsShape', () => {
	it('accepts real-looking creds and rejects incomplete ones', () => {
		assertCredentialsShape(initAuthCreds())

		assert.throws(() => assertCredentialsShape({ ...initAuthCreds(), noiseKey: undefined }), /noiseKey/)
		assert.throws(() => assertCredentialsShape({ ...initAuthCreds(), registrationId: -1 }), /registrationId/)
		assert.throws(() => assertCredentialsShape({ ...initAuthCreds(), registrationId: '5' }), /registrationId/)
		assert.throws(
			() => assertCredentialsShape({ ...initAuthCreds(), signedIdentityKey: { public: Buffer.alloc(0), private: Buffer.alloc(1) } }),
			/signedIdentityKey/
		)
		assert.throws(() => assertCredentialsShape([]), { message: 'Stored authentication credentials are malformed' })
	})
})

describe('useMultiFileAuthState', () => {
	it('persists creds and keys across restarts', async () => {
		const first = await useMultiFileAuthState(dir)
		const _c1 = first.state.creds as { registrationId: number }; _c1.registrationId = 321
		await first.saveCreds()
		await first.state.keys.set({ session: { 'a@s.whatsapp.net:1': Buffer.from('hello') } })

		const second = await useMultiFileAuthState(dir)
		assert.equal(second.state.creds.registrationId, 321)
		const got = await second.state.keys.get('session', ['a@s.whatsapp.net:1'])
		assert.equal(Buffer.from(got['a@s.whatsapp.net:1'] as Uint8Array).toString(), 'hello')

		await second.state.keys.set({ session: { 'a@s.whatsapp.net:1': null } })
		const gone = await second.state.keys.get('session', ['a@s.whatsapp.net:1'])
		assert.equal(gone['a@s.whatsapp.net:1'] as unknown, null)
	})

	it('does not replace corrupt creds with fresh ones, and does not touch the file', async () => {
		await writeFile(join(dir, 'creds.json'), '{"noiseKey":')
		await assert.rejects(useMultiFileAuthState(dir), { name: 'SyntaxError' })
		assert.equal(await readFile(join(dir, 'creds.json'), 'utf-8'), '{"noiseKey":')
	})

	it('restores corrupt creds from the backup on startup', async () => {
		const first = await useMultiFileAuthState(dir)
		const _c2 = first.state.creds as { registrationId: number }; _c2.registrationId = 10
		await first.saveCreds()
		const _c3 = first.state.creds as { registrationId: number }; _c3.registrationId = 11
		await first.saveCreds()
		await writeFile(join(dir, 'creds.json'), '{"noiseKey":')

		const events: RecoveryEvent[] = []
		const second = await useMultiFileAuthState(dir, { onRecovery: event => events.push(event) })
		assert.equal(second.state.creds.registrationId, 10)
		assert.equal(events[0]?.type, 'creds-restored-from-backup')
	})

	it('sweeps .tmp leftovers of interrupted writes at startup', async () => {
		await writeFile(join(dir, 'creds.json.tmp'), 'half')
		await writeFile(join(dir, 'session-1.json.tmp'), 'half')
		await writeFile(join(dir, 'keep.tmp'), 'not ours')

		await useMultiFileAuthState(dir)
		expect(await names(dir)).toEqual(['keep.tmp'])
	})

	// 25 fsync paralel bisa lambat di Termux/CI dengan memori rendah; timeout ini
	// tidak mengubah assertion.
	it('survives 25 concurrent saveCreds calls and ends with valid primary and backup', async () => {
		const { state, saveCreds } = await useMultiFileAuthState(dir)
		await saveCreds()
		await Promise.all(
			Array.from({ length: 25 }, async (_, i) => {
				const _c4 = state.creds as { registrationId: number }; _c4.registrationId = i + 1
				await saveCreds()
			})
		)

		assert.equal(registrationOf(await readFile(join(dir, 'creds.json'), 'utf-8')), 25)
		assert.ok(registrationOf(await readFile(join(dir, 'creds.json.bak'), 'utf-8')) >= 1)
		assert.equal(pendingFileLocks(), 0)
	}, 30_000)

	describe('onCorruptKey', () => {
		it('throws by default (historical strict behaviour)', async () => {
			await writeFile(join(dir, 'session-abc.json'), '{{{')
			const { state } = await useMultiFileAuthState(dir)
			await assert.rejects(async () => { await state.keys.get('session', ['abc']) }, { name: 'SyntaxError' })
			assert.equal(await exists(join(dir, 'session-abc.json')), true)
		})

		it("'quarantine' moves the file aside, treats the key as missing and reports it", async () => {
			await writeFile(join(dir, 'session-abc.json'), '{{{')
			const events: RecoveryEvent[] = []
			const { state } = await useMultiFileAuthState(dir, {
				onCorruptKey: 'quarantine',
				onRecovery: event => events.push(event)
			})

			const got = await state.keys.get('session', ['abc'])
			assert.equal(got.abc as unknown, null)
			assert.equal(await exists(join(dir, 'session-abc.json')), false)
			assert.ok((await names(dir)).some(name => name.startsWith('session-abc.json.corrupt-')))
			assert.equal(events[0]?.type, 'key-quarantined')
			assert.equal(events[0]?.key, 'session-abc.json')
		})

		it("'quarantine' also covers decode failures (app-state-sync-key)", async () => {
			await writeFile(join(dir, 'app-state-sync-key-k1.json'), '{"keyData":5}')
			const spy = jest.spyOn(proto.Message.AppStateSyncKeyData, 'fromObject').mockImplementationOnce(() => { throw new TypeError('invalid keyData') })
			try {
				const { state } = await useMultiFileAuthState(dir, { onCorruptKey: 'quarantine' })

				const got = await state.keys.get('app-state-sync-key', ['k1'])
				assert.equal(got.k1 as unknown, null)
			} finally {
				spy.mockRestore()
			}
		})

		it('never treats an I/O error as corruption', async () => {
			await mkdir(join(dir, 'session-dir.json'))
			const { state } = await useMultiFileAuthState(dir, { onCorruptKey: 'quarantine' })

			await assert.rejects(async () => { await state.keys.get('session', ['dir']) }, { code: 'EISDIR' })
			assert.equal(await exists(join(dir, 'session-dir.json')), true)
		})

		it('does not apply to credentials', async () => {
			await writeFile(join(dir, 'creds.json'), '{{{')
			await assert.rejects(useMultiFileAuthState(dir, { onCorruptKey: 'quarantine' }), { name: 'SyntaxError' })
		})
	})
})

describe('createFileAuthStore', () => {
	it('clear() only removes authentication files', async () => {
		const auth = [
			'creds.json',
			'creds.json.bak',
			'creds.json.tmp',
			'creds.json.corrupt-1-0',
			'session-1.json',
			'pre-key-2.json',
			'lid-mapping-3.json',
			'sender-key-memory-g@g.us.json',
			'app-state-sync-key-x.json.corrupt-9-9'
		]
		const keep = ['package.json', 'package-lock.json', 'tsconfig.json', 'notes.txt', 'README.md', 'session-notes.txt', 'mysession.json']
		for (const name of [...auth, ...keep]) await writeFile(join(dir, name), 'x')

		const store = await createFileAuthStore(dir)
		await store.clear?.()

		expect(await names(dir)).toEqual([...keep].sort())
	})

	it('sweeps and clears stacked temp files such as creds.json.bak.tmp', async () => {
		await writeFile(join(dir, 'creds.json.bak.tmp'), 'half')
		await writeFile(join(dir, 'creds.json.corrupt-1-0.tmp'), 'half')
		await writeFile(join(dir, 'notes.bak.tmp'), 'not ours')

		const store = await createFileAuthStore(dir)
		expect(await names(dir)).toEqual(['notes.bak.tmp'])

		await writeFile(join(dir, 'creds.json.bak.tmp'), 'half')
		await store.clear?.()
		expect(await names(dir)).toEqual(['notes.bak.tmp'])
	})

	it('keys() lists records only', async () => {
		for (const name of ['creds.json', 'creds.json.bak', 'session-1.json', 'session-2.json.corrupt-1-0', 'notes.txt']) {
			await writeFile(join(dir, name), 'x')
		}

		const store = await createFileAuthStore(dir)
		expect((await store.keys()).sort()).toEqual(['creds.json', 'session-1.json'])
	})

	it('keeps the AuthStore contract', async () => {
		const store = await createFileAuthStore(dir)
		assert.equal(await store.get('session-1.json'), null)

		await store.set('session-1.json', 'one')
		await store.setMany({ 'session-2.json': 'two', 'pre-key-3.json': 'three' })

		assert.equal(await store.get('session-1.json'), 'one')
		assert.deepEqual(await store.getMany(['session-1.json', 'session-2.json', 'nope.json']), {
			'session-1.json': 'one',
			'session-2.json': 'two'
		})
		assert.equal(await store.remove('session-1.json'), true)
		assert.equal(await store.remove('session-1.json'), false)
		assert.equal(await store.backend, 'file')
	})

	it('rotates and restores creds through the store + makeAuthStateFromStore', async () => {
		const events: RecoveryEvent[] = []
		const store = await createFileAuthStore(dir, { onRecovery: event => events.push(event) })
		await store.set(CREDS_KEY, credsJson(1))
		await store.set(CREDS_KEY, credsJson(2))
		await writeFile(join(dir, 'creds.json'), 'garbage')

		const { state } = await makeAuthStateFromStore(store)
		assert.equal(state.creds.registrationId, 1)
		assert.equal(events[0]?.type, 'creds-restored-from-backup')
	})

	it('makeAuthStateFromStore: strict by default, quarantine on request', async () => {
		const store = await createFileAuthStore(dir)
		await store.set('session-abc.json', '{{{')

		const strict = await makeAuthStateFromStore(store)
		await assert.rejects(async () => { await strict.state.keys.get('session', ['abc']) }, { name: 'SyntaxError' })

		const events: RecoveryEvent[] = []
		const lenient = await makeAuthStateFromStore(store, {
			onCorruptKey: 'quarantine',
			onRecovery: event => events.push(event)
		})
		const got = await lenient.state.keys.get('session', ['abc'])
		assert.equal(got.abc as unknown, null)
		assert.ok(events[0]?.quarantinedTo)
		assert.equal(await exists(join(dir, 'session-abc.json')), false)
	})

	it('makeAuthStateFromStore rejects stored creds with missing required fields', async () => {
		await writeFile(join(dir, 'creds.json'), '{"me":{"id":"x"}}')
		const store = await createFileAuthStore(dir)
		await assert.rejects(makeAuthStateFromStore(store), { message: /incomplete/ })
	})
})

describe('isAuthFileName', () => {
	it('matches auth files and their siblings, nothing else', () => {
		for (const name of ['creds.json', 'creds.json.bak', 'creds.json.tmp', 'creds.json.corrupt-1700-3', 'session-1.json', 'pre-key-2.json.tmp', 'creds.json.bak.tmp', 'creds.json.corrupt-1-0.tmp']) {
			assert.equal(isAuthFileName(name), true, name)
		}

		for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'creds.txt', 'mycreds.json', 'session-1.txt', 'notes.json.bak']) {
			assert.equal(isAuthFileName(name), false, name)
		}
	})
})
