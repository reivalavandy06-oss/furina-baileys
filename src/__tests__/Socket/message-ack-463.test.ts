import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { ConnectionState, SocketConfig } from '../../Types'
import type { BinaryNode } from '../../WABinary'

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
		this.sent.push(typeof data === 'string' ? Buffer.from(data) : Uint8Array.from(data))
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
const { initAuthCreds } = await import('../../Utils/auth-utils')
const { decodeBinaryNode, S_WHATSAPP_NET } = await import('../../WABinary')

const ME = '11111:1@s.whatsapp.net'

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const setup = () => {
	const creds = initAuthCreds()
	creds.me = { id: ME, name: 'Me' }
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		emitOwnEvents: false,
		auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never
	})
	const ws = sock.ws as unknown as FakeSocketClient

	const answered = new Set<string>()
	const sentNodes: BinaryNode[] = []
	const pump = async () => {
		while (sentNodes.length < ws.sent.length) {
			sentNodes.push(await decodeSentFrame(ws.sent[sentNodes.length]!))
		}

		for (const node of sentNodes) {
			const id = node.attrs.id
			if (node.tag !== 'iq' || !id || answered.has(id)) continue
			answered.add(id)
			ws.emit(`TAG:${id}`, {
				tag: 'iq',
				attrs: { id, type: 'result', from: S_WHATSAPP_NET },
				content: []
			})
		}
	}

	let stopped = false
	const responder = (async () => {
		while (!stopped) {
			await pump()
			await new Promise(resolve => setTimeout(resolve, 2))
		}
	})()

	return {
		sock,
		ws,
		sentNodes: async () => {
			await pump()
			return sentNodes
		},
		end: async () => {
			stopped = true
			await responder
			await new Promise(resolve => setTimeout(resolve, 20))
			await sock.end(undefined)
		}
	}
}

describe('message ack error 463 handling', () => {
	it('does not report an empty reachout timelock answer as lifted', async () => {
		const client = setup()
		const updates: Partial<ConnectionState>[] = []
		client.sock.ev.on('connection.update', update => updates.push(update))
		try {
			await expect(client.sock.fetchAccountReachoutTimelock()).rejects.toThrow()
			await new Promise(resolve => setTimeout(resolve, 30))

			expect(updates.filter(update => update.reachoutTimeLock)).toEqual([])
		} finally {
			await client.end()
		}
	})

	it('refreshes the reachout timelock at most once per cooldown after 463 acks', async () => {
		const client = setup()
		try {
			const ack = (id: string): BinaryNode => ({
				tag: 'ack',
				attrs: { id, from: '22222@s.whatsapp.net', class: 'message', error: '463' }
			})
			client.ws.emit('CB:ack,class:message', ack('MSG_1'))
			await new Promise(resolve => setTimeout(resolve, 30))
			client.ws.emit('CB:ack,class:message', ack('MSG_2'))
			await new Promise(resolve => setTimeout(resolve, 50))

			const mexQueries = (await client.sentNodes()).filter(
				node => node.tag === 'iq' && node.attrs.xmlns === 'w:mex'
			)
			expect(mexQueries).toHaveLength(1)
		} finally {
			await client.end()
		}
	})
})
