import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { GroupMetadata, SocketConfig, WAMessage } from '../../Types'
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
const { unixTimestampSeconds } = await import('../../Utils/generics')

const ME_PN = '15550000001:4@s.whatsapp.net'
const GROUP = '120363000000000001@g.us'
const AUTHOR_LID = '100000000000001@lid'
const AUTHOR_PN = '15550000002@s.whatsapp.net'

const setup = async () => {
	const creds = initAuthCreds()
	creds.me = { id: ME_PN, name: 'Me' }
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		fireInitQueries: false,
		shouldIgnoreJid: () => false,
		auth: { creds, keys: { get: async () => ({}), set: async () => {} } } as any
	} as SocketConfig)

	const groupUpdates: Partial<GroupMetadata>[] = []
	const upserts: WAMessage[] = []
	sock.ev.on('groups.update', updates => groupUpdates.push(...updates))
	sock.ev.on('messages.upsert', ({ messages }) => upserts.push(...messages))

	const ws = sock.ws as unknown as FakeSocketClient

	const notification = (tag: string): BinaryNode => ({
		tag: 'notification',
		attrs: {
			id: `gp2-${tag}`,
			from: GROUP,
			type: 'w:gp2',
			t: String(unixTimestampSeconds()),
			participant: AUTHOR_LID,
			participant_pn: AUTHOR_PN
		},
		content: [{ tag, attrs: {} }]
	})

	return {
		sock,
		ws,
		groupUpdates,
		upserts,
		receive: (tag: string) => ws.emit('CB:notification', notification(tag)),
		waitForUpdates: async (count: number, timeoutMs = 2000) => {
			const deadline = Date.now() + timeoutMs
			while (Date.now() < deadline) {
				sock.ev.flush?.()
				if (groupUpdates.length >= count) return true
				await new Promise(resolve => setTimeout(resolve, 10))
			}

			return groupUpdates.length >= count
		},
		end: async () => {
			await sock.end(undefined)
		}
	}
}

describe('w:gp2 suspension notification', () => {
	it.each([
		['suspended', true],
		['unsuspended', false]
	] as const)('emits groups.update for <%s/> without a message', async (tag, suspended) => {
		const client = await setup()
		try {
			client.receive(tag)
			expect(await client.waitForUpdates(1)).toBe(true)
			client.sock.ev.flush?.()

			expect(client.groupUpdates[0]).toMatchObject({
				id: GROUP,
				suspended,
				author: AUTHOR_LID,
				authorPn: AUTHOR_PN
			})
			expect(client.upserts).toEqual([])
		} finally {
			await client.end()
		}
	})
})
