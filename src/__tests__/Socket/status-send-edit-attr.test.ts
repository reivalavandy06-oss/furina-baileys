import { jest } from '@jest/globals'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'

class FakeSocketClient extends AbstractSocketClient {
	sent: Uint8Array[] = []
	constructor(url: URL, config: SocketConfig) {
		super(url, config)
	}
	get isOpen() {
		return true
	}
	get isClosed() {
		return false
	}
	get isClosing() {
		return false
	}
	get isConnecting() {
		return false
	}
	connect() {}
	close() {}
	send(data: Uint8Array | string, cb?: (err?: Error) => void) {
		this.sent.push(typeof data === 'string' ? Buffer.from(data) : data)
		cb?.()
		return true
	}
}

jest.unstable_mockModule('../../Socket/Client', () => ({
	AbstractSocketClient,
	WebSocketClient: FakeSocketClient
}))

const { DEFAULT_CONNECTION_CONFIG } = await import('../../Defaults')
const { default: makeWASocket } = await import('../../Socket')
const { decodeBinaryNode } = await import('../../WABinary')
const { makeSession } = await import('../TestUtils/session')

const decodeSentFrame = async (frame: Uint8Array) => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const statusViewerKey = {
	remoteJid: 'status@broadcast',
	fromMe: false,
	id: 'STATUS_1',
	participant: '200000000002@lid'
}

const setup = async () => {
	const { state, clear } = await makeSession()
	state.creds.me = { id: '11111111111:1@s.whatsapp.net', lid: '100000000001:1@lid', name: 'Test' }
	const sock = makeWASocket({ ...DEFAULT_CONNECTION_CONFIG, auth: state, markOnlineOnConnect: false })
	const ws = sock.ws as unknown as FakeSocketClient

	return {
		sock,
		ws,
		sent: () => Promise.all(ws.sent.map(decodeSentFrame)),
		teardown: async () => {
			await sock.end(undefined)
			await clear()
		}
	}
}

describe('status send edit attributes', () => {
	it('marks a removed status reaction with edit="7" and leaves a text reaction unset', async () => {
		const { sock, ws, sent, teardown } = await setup()

		await sock.sendMessage('status@broadcast', { react: { text: '', key: statusViewerKey } })
		expect((await sent())[0]!.attrs).toMatchObject({
			to: 'status@broadcast',
			type: 'reaction',
			edit: '7',
			addressing_mode: 'lid'
		})

		ws.sent.length = 0
		await sock.sendMessage('status@broadcast', { react: { text: '❤️', key: statusViewerKey } })
		expect((await sent())[0]!.attrs.edit).toBeUndefined()

		await teardown()
	})

	it('puts a status revoke on the status addressing path with edit="7"', async () => {
		const { sock, sent, teardown } = await setup()

		const posted = await sock.sendMessage('status@broadcast', { text: 'temp status' }, { statusJidList: [] })
		const frames = await sent()
		const revoke = frames.find(node => node.tag === 'message' && node.attrs.type === 'text')

		expect(revoke?.attrs.to).toBe('status@broadcast')
		expect(revoke?.attrs.edit).toBeUndefined()

		// revoke of the status uses the original key; the caller's key must stay untouched
		await sock.sendMessage('status@broadcast', { delete: posted!.key }, { statusJidList: [] })
		const all = await sent()
		const revokeStanza = all[all.length - 1]!
		expect(revokeStanza.attrs).toMatchObject({ to: 'status@broadcast', edit: '7' })
		expect((revokeStanza.content as { tag: string }[]).some(child => child.tag === 'enc')).toBe(true)
		expect(posted!.key.remoteJid).toBe('status@broadcast')

		await teardown()
	})
})
