import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig, WAMessageKey } from '../../Types'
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
const { proto } = await import('../../../WAProto/index.js')
const { default: makeWASocket } = await import('../../Socket')
const { initAuthCreds } = await import('../../Utils/auth-utils')
const { decodeBinaryNode } = await import('../../WABinary')

const ME = '11111:1@s.whatsapp.net'
const CHAT = '22222@s.whatsapp.net'
const OLDEST_KEY: WAMessageKey = { remoteJid: CHAT, id: 'OLDEST_MSG_1', fromMe: false }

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
		auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never,
		makeSignalRepository: (auth: any, logger: any, pn: any) => ({
			...DEFAULT_CONNECTION_CONFIG.makeSignalRepository(auth, logger, pn),
			validateSession: async () => ({ exists: true }),
			encryptMessage: async () => ({ type: 'msg' as const, ciphertext: new Uint8Array([1, 2, 3]) })
		})
	})
	const ws = sock.ws as unknown as FakeSocketClient

	const sentStanzas = async () => {
		const nodes = await Promise.all(ws.sent.map(decodeSentFrame))
		return nodes.filter(node => node.tag === 'message')
	}

	return {
		sock,
		ws,
		sentStanzas,
		end: async () => {
			await sock.end(undefined)
		}
	}
}

describe('fetchMessageHistory & peer data operation stanzas', () => {
	it('attaches privacy_sensitive="1" and peer metadata for HISTORY_SYNC_ON_DEMAND', async () => {
		const client = setup()
		try {
			await client.sock.fetchMessageHistory(50, OLDEST_KEY, 1700000000)
			const [stanza] = await client.sentStanzas()
			expect(stanza).toBeDefined()
			expect(stanza!.attrs.category).toBe('peer')
			expect(stanza!.attrs.push_priority).toBe('high_force')
			expect(stanza!.attrs.privacy_sensitive).toBe('1')
		} finally {
			await client.end()
		}
	})

	it('omits privacy_sensitive for non-history peer data operations', async () => {
		const client = setup()
		try {
			await client.sock.sendPeerDataOperationMessage({
				peerDataOperationRequestType: proto.Message.PeerDataOperationRequestType.PLACEHOLDER_MESSAGE_RESEND,
				placeholderMessageResendRequest: [{ messageKey: OLDEST_KEY }]
			})
			await client.sock.sendPeerDataOperationMessage({
				peerDataOperationRequestType: proto.Message.PeerDataOperationRequestType.GENERATE_LINK_PREVIEW,
				requestUrlPreview: [{ url: 'https://example.com' }]
			})
			const stanzas = await client.sentStanzas()
			expect(stanzas).toHaveLength(2)
			for (const stanza of stanzas) {
				expect(stanza.attrs.category).toBe('peer')
				expect(stanza.attrs.push_priority).toBe('high_force')
				expect(stanza.attrs.privacy_sensitive).toBeUndefined()
			}
		} finally {
			await client.end()
		}
	})
})
