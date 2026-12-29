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

const ME_PN = '111111111111:1@s.whatsapp.net'
const ME_LID = '222222222222222:1@lid'

describe('status@broadcast receipts from own device', () => {
	it('is ignored when status@broadcast is ignored instead of checking the recipient', async () => {
		const creds = initAuthCreds()
		creds.me = { id: ME_PN, lid: ME_LID, name: 'Me' }
		const sock = makeWASocket({
			...DEFAULT_CONNECTION_CONFIG,
			logger: P({ level: 'silent' }),
			markOnlineOnConnect: false,
			shouldIgnoreJid: jid => jid === 'status@broadcast',
			auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never
		})
		const updates: unknown[] = []
		sock.ev.on('message-receipt.update', update => updates.push(update))
		try {
			const ws = sock.ws as unknown as FakeSocketClient
			const node: BinaryNode = {
				tag: 'receipt',
				attrs: {
					from: 'status@broadcast',
					participant: ME_LID,
					recipient: ME_PN,
					id: 'STATUS_MSG_1',
					type: 'read',
					t: '1700000000'
				}
			}
			ws.emit('CB:receipt', node)
			await new Promise(resolve => setTimeout(resolve, 30))
			sock.ev.flush?.()
			expect(updates).toEqual([])
		} finally {
			await sock.end(undefined)
		}
	})
})
