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
const CONTACT = '222222222222222@lid'
const GROUP = '120363000000000000@g.us'

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const relayGroupMessage = async () => {
	const creds = initAuthCreds()
	creds.me = { id: ME_PN, lid: ME_LID, name: 'Me' }
	const encryptedJids: string[] = []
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

	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		cachedGroupMetadata: async () =>
			({
				id: GROUP,
				addressingMode: 'lid',
				participants: [{ id: '5511999999999@s.whatsapp.net' }, { id: CONTACT }]
			}) as never,
		userDevicesCache: {
			mget: async () => ({
				// sender account (device 4 is this socket): zero device + companion devices, including this socket
				'5511999999999': [
					{ user: '5511999999999', server: 's.whatsapp.net', device: 0 },
					{ user: '5511999999999', server: 's.whatsapp.net', device: 4 },
					{ user: '5511999999999', server: 's.whatsapp.net', device: 7 }
				],
				'222222222222222': [
					{ user: '222222222222222', server: 'lid', device: 0 },
					{ user: '222222222222222', server: 'lid', device: 3 }
				]
			}),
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
				encryptMessage: async ({ jid }: { jid: string }) => {
					encryptedJids.push(jid)
					return { type: 'msg' as const, ciphertext: new Uint8Array([9]) }
				},
				getSenderKeyDistributionMessage: async () => new Uint8Array([4, 5])
			}
		}
	})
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

	const waitFor = async (predicate: (nodes: BinaryNode[]) => boolean, timeoutMs = 5000) => {
		const deadline = Date.now() + timeoutMs
		while (Date.now() < deadline) {
			await pump().catch(() => {})
			if (predicate(sentNodes)) return true
			await new Promise(resolve => setTimeout(resolve, 20))
		}

		return predicate(sentNodes)
	}

	return {
		sock,
		ws,
		encryptedJids,
		senderKeyMemory,
		sentNodes,
		pump,
		waitFor,
		end: async () => {
			stopped = true
			await responder
			await sock.end(undefined)
		}
	}
}

const participantJids = (node: BinaryNode): string[] => {
	const participants = (node.content as BinaryNode[]).find(child => child.tag === 'participants')
	if (!participants || !Array.isArray(participants.content)) return []
	return participants.content
		.filter((child): child is BinaryNode => typeof child === 'object' && child.tag === 'to')
		.map(child => child.attrs.jid!)
		.filter(Boolean)
}

describe('group sender-key distribution (H3 documented behavior)', () => {
	it('skips the exact sender device but includes other own devices in group SKDM recipients', async () => {
		const client = await relayGroupMessage()
		try {
			await client.sock.relayMessage(GROUP, { conversation: 'hello group' }, { messageId: 'GROUP_MSG_1' })
			const found = await client.waitFor(nodes => nodes.some(n => n.tag === 'message' && n.attrs.id === 'GROUP_MSG_1'))
			expect(found).toBe(true)

			const messageNode = client.sentNodes.find(n => n.tag === 'message' && n.attrs.id === 'GROUP_MSG_1')!
			const recipients = participantJids(messageNode)

			// own account zero-device and other companion devices are not filtered
			// out of the group fanout (device 0 is encoded without a device suffix)
			expect(recipients).toEqual(
				expect.arrayContaining(['5511999999999@s.whatsapp.net', '5511999999999:7@s.whatsapp.net'])
			)
			// this socket's own device is excluded from the fanout
			expect(recipients).not.toContain('5511999999999:4@s.whatsapp.net')
			expect(recipients).toEqual(expect.arrayContaining([CONTACT, '222222222222222:3@lid']))
			// pairwise encryption targeted own devices too (SKDM copy path)
			expect(client.encryptedJids).toEqual(
				expect.arrayContaining(['5511999999999@s.whatsapp.net', '5511999999999:7@s.whatsapp.net'])
			)
			expect(client.encryptedJids).not.toContain('5511999999999:4@s.whatsapp.net')
			// sender-key memory records every recipient that got the SKDM
			const groupMemory = client.senderKeyMemory[GROUP] || {}
			expect(Object.keys(groupMemory)).toEqual(
				expect.arrayContaining(['5511999999999@s.whatsapp.net', '5511999999999:7@s.whatsapp.net'])
			)
			expect(Object.keys(groupMemory)).not.toContain('5511999999999:4@s.whatsapp.net')
		} finally {
			await client.end()
		}
	})
})
