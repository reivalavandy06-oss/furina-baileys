import { jest } from '@jest/globals'
import P from 'pino'
import { proto } from '../../../WAProto'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
import type { BinaryNode } from '../../WABinary'

/** In-memory socket client: never connects, records every frame the socket sends */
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
const { unpadRandomMax16 } = await import('../../Utils/generics')

const ME_PN = '5511999999999:4@s.whatsapp.net'
const ME_LID = '123456789012345:4@lid'
const CONTACT_DEVICE = '222222222222222:3@lid'
const PRIMARY = '222222222222222@lid'
const GROUP = '120363000000000000@g.us'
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

const retryReceipt = (id: string, count: number, moreIds: string[] = [], from = CONTACT_DEVICE): BinaryNode => ({
	tag: 'receipt',
	attrs: { from, id, type: 'retry', t: SENT_AT },
	content: [
		...(moreIds.length
			? [{ tag: 'list' as const, attrs: {}, content: moreIds.map(itemId => ({ tag: 'item' as const, attrs: { id: itemId } })) }]
			: []),
		{ tag: 'retry' as const, attrs: { count: String(count), id, t: SENT_AT, v: '1' } }
	]
})

type KeysStore = { get: (type: string, ids: string[]) => Promise<Record<string, any>>; set: (data: any) => Promise<void> }

const setup = (
	{
		maxMsgRetryCount = 3,
		keys = { get: async () => ({}), set: async () => {} },
		shouldIgnoreJid = () => false,
		decryptError
	}: {
		maxMsgRetryCount?: number
		keys?: KeysStore
		shouldIgnoreJid?: (jid: string) => boolean
		decryptError?: Error
	} = {}
) => {
	const encrypted: { jid: string; message: proto.IMessage }[] = []
	const creds = initAuthCreds()
	creds.me = { id: ME_PN, lid: ME_LID, name: 'Me' }

	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		maxMsgRetryCount,
		shouldIgnoreJid,
		getMessage: async () => ({ conversation: 'hello' }),
		auth: { creds, keys } as any,
		makeSignalRepository: (auth, logger, pnFromLIDUSync) => {
			const repo = DEFAULT_CONNECTION_CONFIG.makeSignalRepository(auth, logger, pnFromLIDUSync)
			return {
				...repo,
				validateSession: async () => ({ exists: true }),
				decryptMessage: async () => {
					throw decryptError ?? new Error('No session record')
				},
				encryptMessage: async ({ jid, data }: { jid: string; data: Uint8Array }) => {
					encrypted.push({ jid, message: proto.Message.decode(unpadRandomMax16(data)) })
					return { type: 'msg' as const, ciphertext: new Uint8Array([1, 2, 3]) }
				}
			} as typeof repo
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
			ws.emit(`TAG:${id}`, {
				tag: 'iq',
				attrs: { id, type: 'result', from: S_WHATSAPP_NET },
				content: [{ tag: 'list', attrs: {} }]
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
		encrypted,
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
		sent: async (tag: string) => {
			await pump()
			return sentNodes.filter(node => node.tag === tag)
		},
		end: async () => {
			stopped = true
			await responder
			await sock.end(undefined)
		}
	}
}

const retryAck = (id: string) => ({
	tag: 'message',
	attrs: { from: CONTACT_DEVICE, id, type: 'text', t: SENT_AT },
	content: [{ tag: 'enc', attrs: { v: '2', type: 'msg' }, content: new Uint8Array([1]) }]
})

describe('retry resend target', () => {
	it.each([
		['a companion', CONTACT_DEVICE],
		['a primary phone', PRIMARY]
	])('resends only to the device that asked, %s', async (_, from) => {
		const client = setup()
		try {
			await client.receive(retryReceipt('MSG_A', 1, [], from))

			const messages = await client.sent('message')
			expect(messages).toHaveLength(1)
			expect(messages[0]!.attrs.to).toBe(from)
			expect(messages[0]!.attrs.recipient).toBeUndefined()
			const content = messages[0]!.content as BinaryNode[]
			expect(content.filter(node => node.tag === 'enc').map(node => node.attrs.count)).toEqual(['1'])
			expect([...new Set(client.encrypted.map(e => e.jid))]).toEqual([from])
			expect(client.encrypted.every(e => e.jid === from)).toBe(true)
		} finally {
			await client.end()
		}
	})

	it('keeps the retry count on every message of a batched receipt', async () => {
		const client = setup()
		try {
			await client.receive(retryReceipt('MSG_A', 2, ['MSG_B'], CONTACT_DEVICE))

			const messages = await client.sent('message')
			expect(messages).toHaveLength(2)
			for (const msg of messages) {
				expect(msg.attrs.to).toBe(CONTACT_DEVICE)
				const content = msg.content as BinaryNode[]
				expect(content.find(node => node.tag === 'enc')?.attrs.count).toBe('2')
			}
			expect(messages.map(m => m.attrs.id)).toEqual(['MSG_A', 'MSG_B'])
		} finally {
			await client.end()
		}
	})
})

describe('plain acks in message handling', () => {
	it('acks an ignored JID without an error reason', async () => {
		const client = setup({ shouldIgnoreJid: () => true })
		try {
			client.ws.emit('CB:message', {
				tag: 'message',
				attrs: { from: '333333333333333@s.whatsapp.net', id: 'IGNORED_1', type: 'text', t: SENT_AT },
				content: []
			})

			const acks = await client.sent('ack')
			const ack = acks.find(node => node.attrs.id === 'IGNORED_1')
			expect(ack).toBeDefined()
			expect(ack!.attrs.error).toBeUndefined()
		} finally {
			await client.end()
		}
	})

	it('acks a message that needed a retry receipt without an error reason', async () => {
		const client = setup()
		try {
			client.ws.emit('CB:message', retryAck('FAIL_1'))

			await client.waitFor(nodes => nodes.some(node => node.tag === 'ack' && node.attrs.id === 'FAIL_1'))
			const acks = await client.sent('ack')
			const ack = acks.find(node => node.attrs.id === 'FAIL_1')
			expect(ack).toBeDefined()
			expect(ack!.attrs.error).toBeUndefined()
			const receipts = await client.sent('receipt')
			expect(receipts.some(node => node.attrs.type === 'retry' && node.attrs.id === 'FAIL_1')).toBe(true)
		} finally {
			await client.end()
		}
	})
})

describe('group sender key retry', () => {
	const PN_DEVICE = '5522222222222:3@s.whatsapp.net'
	const OTHERS = { '222222222222222@lid': true, '333333333333333:3@lid': true }

	/** the sender-key-memory of GROUP after the device asks for a retry */
	const memoryAfterRetry = async (memory: Record<string, boolean>, requester: string, mapped = true) => {
		const rows = new Map<string, unknown>([[`sender-key-memory/${GROUP}`, memory]])
		if (mapped) {
			rows.set('lid-mapping/5522222222222', '222222222222222')
			rows.set('lid-mapping/222222222222222_reverse', '5522222222222')
		}

		const keys: KeysStore = {
			get: async (type, ids) =>
				Object.fromEntries(
					ids.filter(id => rows.has(`${type}/${id}`)).map(id => [id, rows.get(`${type}/${id}`)])
			),
			set: async data => {
				for (const [type, entries] of Object.entries(data)) {
					for (const [id, value] of Object.entries(entries as Record<string, unknown>)) {
						rows.set(`${type}/${id}`, value)
					}
				}
			}
		}
		const client = setup({ keys })
		try {
			const receipt = retryReceipt('MSG_G', 1, [], GROUP)
			receipt.attrs.participant = requester
			await client.receive(receipt)
			await client.waitFor(nodes => nodes.some(node => node.tag === 'message' && node.attrs.id === 'MSG_G'))
			return rows.get(`sender-key-memory/${GROUP}`)
		} finally {
			await client.end()
		}
	}

	it('is forgotten only for the device that asked', async () => {
		expect(await memoryAfterRetry({ ...OTHERS, [CONTACT_DEVICE]: true }, CONTACT_DEVICE)).toEqual(OTHERS)
	})

	it('is forgotten when the retry comes in the other addressing', async () => {
		expect(await memoryAfterRetry({ ...OTHERS, [CONTACT_DEVICE]: true }, PN_DEVICE)).toEqual(OTHERS)
	})

	it('is kept for a LID that shares its digits with the phone number that asked', async () => {
		const sameDigits = { '5522222222222:3@lid': true }
		expect(await memoryAfterRetry({ ...sameDigits, [CONTACT_DEVICE]: true }, PN_DEVICE)).toEqual(sameDigits)
	})

	it('stays as it is when the device was not in it', async () => {
		expect(await memoryAfterRetry(OTHERS, CONTACT_DEVICE)).toEqual(OTHERS)
	})

	it('is forgotten for everyone when the device cannot be matched', async () => {
		expect(await memoryAfterRetry({ ...OTHERS, [CONTACT_DEVICE]: true }, PN_DEVICE, false)).toBeNull()
	})
})
