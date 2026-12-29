import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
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
const { decodeBinaryNode } = await import('../../WABinary')

const ME = '100000000001:1@s.whatsapp.net'

/** the Noise handshake never runs, so frames are [intro][3-byte length][node] */
const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const makeSocket = ({ name, markOnlineOnConnect = true }: { name?: string; markOnlineOnConnect?: boolean }) => {
	const creds = initAuthCreds()
	creds.me = { id: ME, name }
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect
	})
	const ws = sock.ws as unknown as FakeSocketClient
	ws.sent = []
	return { sock, ws }
}

const sentPresences = async (ws: FakeSocketClient) => {
	const nodes = await Promise.all(ws.sent.map(decodeSentFrame))
	return nodes.filter(node => node.tag === 'presence')
}

describe('presence without a push name', () => {
	it('sends available without a name when no push name is known yet', async () => {
		const { sock, ws } = makeSocket({})

		await sock.sendPresenceUpdate('available')

		const presences = await sentPresences(ws)
		expect(presences).toHaveLength(1)
		expect(presences[0]!.attrs).toEqual({ type: 'available' })
		await sock.end(undefined)
	})

	it('sends unavailable without a name when the account is set unavailable', async () => {
		const { sock, ws } = makeSocket({ markOnlineOnConnect: false })

		await sock.sendPresenceUpdate('unavailable')

		const presences = await sentPresences(ws)
		expect(presences).toHaveLength(1)
		expect(presences[0]!.attrs).toEqual({ type: 'unavailable' })
		await sock.end(undefined)
	})

	it('includes the push name when one is known', async () => {
		const { sock, ws } = makeSocket({ name: 'Synthetic@Name' })

		await sock.sendPresenceUpdate('available')

		const presences = await sentPresences(ws)
		expect(presences).toHaveLength(1)
		expect(presences[0]!.attrs).toEqual({ type: 'available', name: 'SyntheticName' })
		await sock.end(undefined)
	})

	it('reports the socket as online when sending available without a name', async () => {
		const { sock } = makeSocket({})
		const updates: boolean[] = []
		sock.ev.on('connection.update', ({ isOnline }) => {
			if (isOnline !== undefined) updates.push(isOnline)
		})

		await sock.sendPresenceUpdate('available')

		expect(updates).toEqual([true])
		await sock.end(undefined)
	})
})
