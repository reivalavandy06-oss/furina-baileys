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
		const handler = (this as unknown as { __respond?: (client: FakeSocketClient, bytes: Uint8Array) => void }).__respond
		handler?.(this, this.sent[this.sent.length - 1]!)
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

const PN = '100000000002@s.whatsapp.net'
const LID = '200000000002@lid'
const GROUP = '120363000000000001@g.us'

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const makeSocket = (mappings: Record<string, string> = {}) => {
	const creds = initAuthCreds()
	creds.me = { id: '100000000001:1@s.whatsapp.net', name: 'Synthetic' }
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		auth: {
			creds,
			keys: {
				get: async (type: string) => (type === 'lid-mapping' ? mappings : {}) as never,
				set: async () => ({})
			}
		} as never,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false
	})
	const ws = sock.ws as unknown as FakeSocketClient
	ws.sent = []
	;(ws as unknown as { __respond?: (client: FakeSocketClient, bytes: Uint8Array) => void }).__respond = (client, bytes) => {
		void decodeSentFrame(bytes).then(node => {
			if (node.attrs.xmlns === 'usync') {
				const id = node.attrs.id
				client.emit(`TAG:${id}`, {
					tag: 'iq',
					attrs: { from: S_WHATSAPP_NET, type: 'error', id },
					content: [{ tag: 'error', attrs: { code: '500', text: 'internal-server-error' } }]
				})
			}
		})
	}
	return { sock, ws }
}

describe('presenceSubscribe LID', () => {
	const known = { '100000000002': '200000000002' }

	it.each([
		['a phone number to its LID', PN, known, LID],
		['a device of a phone number to its LID', '100000000002:5@s.whatsapp.net', known, LID],
		['a LID with a device to the LID', '200000000002:5@lid', {}, LID],
		['a phone number that has no LID to the number', PN, {}, PN],
		['a group to the group', GROUP, {}, GROUP]
	])('subscribes %s', async (_, jid, mappings, to) => {
		const { sock, ws } = makeSocket(mappings)

		await sock.presenceSubscribe(jid)
		const presences = (await Promise.all(ws.sent.map(decodeSentFrame))).filter(node => node.tag === 'presence')

		expect(presences).toHaveLength(1)
		expect(presences[0]!.attrs).toMatchObject({ to, type: 'subscribe' })
		await sock.end(undefined)
	})

	it('reads non-numeric last values and empty group counts', async () => {
		const { sock, ws } = makeSocket()
		const updates: unknown[] = []
		sock.ev.on('presence.update', update => updates.push(update))

		ws.emit('CB:presence', { tag: 'presence', attrs: { from: LID, type: 'unavailable', last: 'deny' } })
		ws.emit('CB:presence', { tag: 'presence', attrs: { from: GROUP, type: 'unavailable' } })
		await new Promise(resolve => setTimeout(resolve, 0))

		expect(updates).toEqual([
			{ id: LID, presences: { [LID]: { lastKnownPresence: 'unavailable', lastSeen: undefined, groupOnlineCount: undefined } } },
			{ id: GROUP, presences: { [GROUP]: { lastKnownPresence: 'unavailable', lastSeen: undefined, groupOnlineCount: 0 } } }
		])
		await sock.end(undefined)
	})
})
