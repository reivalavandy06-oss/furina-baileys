import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
import type { BinaryNode } from '../../WABinary'

/** In-memory socket client: never connects, records every frame the socket sends */
class FakeSocketClient extends AbstractSocketClient {
	sent: Uint8Array[] = []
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

const ME_PN = '5511999999999:4@s.whatsapp.net'
const ME_LID = '123456789012345:4@lid'
const GROUP = '120363000000000000@g.us'
const ALICE_LID = '222222222222222@lid'
const ALICE_DEVICE = '222222222222222:3@lid'
const BOB_LID = '333333333333333@lid'
const EVE_DEVICE = '999999999999999:3@lid'
const CAROL_LID = '444444444444444@lid'
const CAROL_DEVICE = '444444444444444:3@lid'
const SENT_AT = '1700000000'

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const retryReceipt = (id: string, from: string): BinaryNode => ({
	tag: 'receipt',
	attrs: { from: GROUP, id, type: 'retry', t: SENT_AT, participant: from },
	content: [{ tag: 'retry', attrs: { count: '1', id, t: SENT_AT, v: '1' } }]
})

const groupMetadataNode = (participants: string[]): BinaryNode => ({
	tag: 'iq',
	attrs: { type: 'result', from: GROUP },
	content: [
		{
			tag: 'group',
			attrs: { id: GROUP, subject: 'Retry test', addressing_mode: 'lid' },
			content: participants.map(jid => ({ tag: 'participant' as const, attrs: { jid } }))
		}
	]
})

const setup = ({ cachedParticipants = [ALICE_LID, BOB_LID], freshParticipants }: { cachedParticipants?: string[]; freshParticipants?: string[] } = {}) => {
	const creds = initAuthCreds()
	creds.me = { id: ME_PN, lid: ME_LID, name: 'Me' }
	const senderKeyMemory: Record<string, Record<string, boolean>> = {}

	const keys = {
		get: async (type: string, ids: string[]) =>
			type === 'sender-key-memory'
				? Object.fromEntries(ids.filter(id => senderKeyMemory[id] !== undefined).map(id => [id, senderKeyMemory[id]]))
				: {},
		set: async (data: Record<string, Record<string, unknown>>) => {
			for (const [type, entries] of Object.entries(data)) {
				if (type === 'sender-key-memory') {
					Object.assign(senderKeyMemory, entries)
				}
			}
		}
	}

	const deviceCache: Record<string, { user: string; server: string; device: number }[]> = {
		'5511999999999': [
			{ user: '5511999999999', server: 's.whatsapp.net', device: 0 },
			{ user: '5511999999999', server: 's.whatsapp.net', device: 4 }
		],
		[ALICE_LID.split('@')[0]!]: [
			{ user: ALICE_LID.split('@')[0]!, server: 'lid', device: 0 },
			{ user: ALICE_LID.split('@')[0]!, server: 'lid', device: 3 }
		],
		[BOB_LID.split('@')[0]!]: [{ user: BOB_LID.split('@')[0]!, server: 'lid', device: 0 }]
	}

	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		getMessage: async () => ({ conversation: 'hello' }),
		cachedGroupMetadata: async () =>
			({
				id: GROUP,
				addressingMode: 'lid',
				participants: cachedParticipants.map(id => ({ id }))
			}) as never,
		userDevicesCache: {
			mget: async (jids: string[]) =>
				Object.fromEntries(
					jids
						.map(jid => jid.split('@')[0]!.split(':')[0]!)
						.filter(user => deviceCache[user])
						.map(user => [user, deviceCache[user]])
				),
			get: async () => undefined,
			set: async () => {},
			del: async () => {},
			flushAll: () => {}
		} as never,
		auth: { creds, keys } as never,
		makeSignalRepository: (
			...[auth, logger, pnFromLIDUSync]: Parameters<NonNullable<SocketConfig['makeSignalRepository']>>
		) => {
			const repo = DEFAULT_CONNECTION_CONFIG.makeSignalRepository(auth, logger, pnFromLIDUSync)
			return {
				...repo,
				validateSession: async () => ({ exists: true, registrationId: 1 }),
				encryptGroupMessage: async () => ({
					ciphertext: new Uint8Array([1, 2, 3]),
					senderKeyDistributionMessage: new Uint8Array([4, 5])
				}),
				getSenderKeyDistributionMessage: async () => new Uint8Array([4, 5]),
				encryptMessage: async () => ({ type: 'msg' as const, ciphertext: new Uint8Array([9]) })
			}
		}
	} as SocketConfig)
	const ws = sock.ws as unknown as FakeSocketClient

	const sentNodes: BinaryNode[] = []
	const answered = new Set<string>()
	const pump = async () => {
		while (sentNodes.length < ws.sent.length) {
			sentNodes.push(await decodeSentFrame(ws.sent[sentNodes.length]!))
		}

		for (const node of sentNodes) {
			const id = node.attrs.id
			if (node.tag !== 'iq' || !id || answered.has(id)) continue
			answered.add(id)
			const query = Array.isArray(node.content) ? node.content.find(child => child.tag === 'query') : undefined
			ws.emit(`TAG:${id}`, {
				...(query && freshParticipants ? groupMetadataNode(freshParticipants) : { tag: 'iq', attrs: {}, content: [{ tag: 'list', attrs: {} }] }),
				attrs: { id, type: 'result', from: query ? GROUP : S_WHATSAPP_NET }
			})
		}
	}

	let stopped = false
	const responder = (async () => {
		while (!stopped) {
			await pump().catch(() => {})
			await new Promise(resolve => setTimeout(resolve, 2))
		}
	})()

	const [handleReceipt] = ws.listeners('CB:receipt') as ((node: BinaryNode) => Promise<void>)[]

	return {
		sock,
		ws,
		receive: (node: BinaryNode) => handleReceipt!(node),
		waitFor: async (predicate: (nodes: BinaryNode[]) => boolean, timeoutMs = 5000) => {
			const deadline = Date.now() + timeoutMs
			while (Date.now() < deadline) {
				await pump().catch(() => {})
				if (predicate(sentNodes)) return true
				await new Promise(resolve => setTimeout(resolve, 20))
			}

			return predicate(sentNodes)
		},
		messages: async (id: string) => {
			await pump()
			return sentNodes.filter(node => node.tag === 'message' && node.attrs.id === id)
		},
		end: async () => {
			stopped = true
			await responder
			await sock.end(undefined)
		}
	}
}

describe('retry recipient authorization', () => {
	it('resends a group message to a recorded participant device', async () => {
		const client = setup()
		try {
			await client.sock.relayMessage(GROUP, { conversation: 'hello group' }, { messageId: 'MSG_G' })
			expect(await client.waitFor(nodes => nodes.some(n => n.tag === 'message' && n.attrs.id === 'MSG_G'))).toBe(true)

			await client.receive(retryReceipt('MSG_G', ALICE_DEVICE))
			expect(await client.waitFor(nodes => nodes.filter(n => n.tag === 'message' && n.attrs.id === 'MSG_G').length === 2)).toBe(
				true
			)
			const resent = await client.messages('MSG_G')
			expect(resent[1]!.attrs.participant).toBe(ALICE_DEVICE)
		} finally {
			await client.end()
		}
	})

	it('ignores a group retry from someone who was not a recipient', async () => {
		const client = setup()
		try {
			await client.sock.relayMessage(GROUP, { conversation: 'hello group' }, { messageId: 'MSG_G' })
			expect(await client.waitFor(nodes => nodes.some(n => n.tag === 'message' && n.attrs.id === 'MSG_G'))).toBe(true)

			await client.receive(retryReceipt('MSG_G', EVE_DEVICE))
			await new Promise(resolve => setTimeout(resolve, 200))
			const resent = await client.messages('MSG_G')
			expect(resent).toHaveLength(1)
		} finally {
			await client.end()
		}
	})

	it('allows a group member who joined after the message was sent', async () => {
		const client = setup({ cachedParticipants: [ALICE_LID, BOB_LID], freshParticipants: [ALICE_LID, BOB_LID, CAROL_LID] })
		try {
			await client.sock.relayMessage(GROUP, { conversation: 'hello group' }, { messageId: 'MSG_G' })
			expect(await client.waitFor(nodes => nodes.some(n => n.tag === 'message' && n.attrs.id === 'MSG_G'))).toBe(true)

			await client.receive(retryReceipt('MSG_G', CAROL_DEVICE))
			expect(await client.waitFor(nodes => nodes.filter(n => n.tag === 'message' && n.attrs.id === 'MSG_G').length === 2)).toBe(
				true
			)
		} finally {
			await client.end()
		}
	})

	it('still resends direct message retries from an unknown device', async () => {
		const client = setup()
		try {
			await client.receive({
				tag: 'receipt',
				attrs: { from: EVE_DEVICE, id: 'MSG_DM', type: 'retry', t: SENT_AT },
				content: [{ tag: 'retry', attrs: { count: '1', id: 'MSG_DM', t: SENT_AT, v: '1' } }]
			})
			expect(await client.waitFor(nodes => nodes.some(n => n.tag === 'message' && n.attrs.id === 'MSG_DM'))).toBe(true)
		} finally {
			await client.end()
		}
	})
})
