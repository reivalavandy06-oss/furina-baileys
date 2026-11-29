import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jest } from '@jest/globals'
jest.setTimeout(600000)
import { fileURLToPath } from 'node:url'
const __dirname = fileURLToPath(new URL('.', import.meta.url))
import { readCredsFile, sweepTempFiles } from '../../../Utils/auth/file-io'

const ROUNDS = Number(process.env.CRASH_ROUNDS ?? 40)
const childScript = join(__dirname, 'crash-child.ts')
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const killMidWrite = async (mode: 'atomic' | 'legacy'): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), `crash-${mode}-`))
	const child = spawn(process.execPath, ['--import', 'tsx', childScript, dir, mode], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
	const exited = new Promise(resolve => child.once('exit', resolve))

	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('child did not become ready in time')), 30_000)
		child.on('message', message => {
			if (message === 'ready') {
				clearTimeout(timer)
				resolve()
			}
		})
		child.once('error', err => { clearTimeout(timer); reject(err) })
		child.once('exit', () => { clearTimeout(timer); reject(new Error('child exited before it was ready')) })
	})

	await sleep(Math.floor(Math.random() * 150))
	child.kill('SIGKILL')
	await exited
	return dir
}

const parses = async (file: string) => {
	try {
		JSON.parse(await readFile(file, 'utf-8'))
		return true
	} catch {
		return false
	}
}

describe(`kill -9 in the middle of saving creds (${ROUNDS} rounds each)`, () => {
	it('legacy writeFile (negative control): shows the corruption this patch removes', async () => {
		let corrupt = 0
		for (let round = 0; round < ROUNDS; round++) {
			const dir = await killMidWrite('legacy')
			if (!(await parses(join(dir, 'creds.json')))) corrupt++
			await rm(dir, { recursive: true, force: true })
		}

		console.log(`    legacy writeFile: ${corrupt}/${ROUNDS} rounds left a truncated creds.json`)
	})

	it('atomic write: creds.json is always complete and loadable', async () => {
		let tmpLeftovers = 0
		for (let round = 0; round < ROUNDS; round++) {
			const dir = await killMidWrite('atomic')
			const primary = join(dir, 'creds.json')

			assert.equal(await parses(primary), true, `round ${round}: creds.json must parse after SIGKILL`)
			assert.ok(await readCredsFile(primary), `round ${round}: creds must load`)

			if ((await readdir(dir)).some(name => name.endsWith('.tmp'))) tmpLeftovers++
			await sweepTempFiles(dir)
			assert.equal((await readdir(dir)).some(name => name.endsWith('.tmp')), false)
			await rm(dir, { recursive: true, force: true })
		}

		console.log(`    atomic write: 0/${ROUNDS} corrupt, ${tmpLeftovers}/${ROUNDS} left a .tmp that the startup sweep removed`)
	})
})
