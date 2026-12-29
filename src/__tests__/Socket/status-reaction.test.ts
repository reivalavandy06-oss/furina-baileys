import { jest } from '@jest/globals'
import P from 'pino'
import { proto } from '../../../WAProto'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
import { type BinaryNode, getBinaryNodeChild, getBinaryNodeChildBuffer, getBinaryNodeChildren } from '../../WABinary'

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
const { unpadRandomMax16 } = await import('../../Utils/generics')
const { makeSession } = await import('../TestUtils/session')

const ME_PN = '11111111111:1@s.whatsapp.net'
const ME_LID = '100000000001:1@lid'
const POSTER_PN = '22222222222@s.whatsapp.net'
const POSTER_LID = '200000000002@lid'
const UNMAPPED_PN = '33333333333@s.whatsapp.net'

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const decodeEncrypted = (enc: BinaryNode | undefined) =>
	proto.Message.decode(unpadRandomMax16(enc?.content as Uint8Array))

const setup = async ({ pkmsgFor }: { pkmsgFor?: string } = {}) => {
	const { state, clear } = await makeSession()
	state.creds.me = { id: ME_PN, lid: ME_LID, name: 'Test' }
	let groupEncryptCalls = 0
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		auth: state,
		markOnlineOnConnect: false,
		makeSignalRepository: (auth, logger, pnFromLIDUSync) => {
			const repo = DEFAULT_CONNECTION_CONFIG.makeSignalRepository(auth, logger, pnFromLIDUSync)
			return {
				...repo,
				lidMapping: {
					...repo.lidMapping,
					getLIDForPN: async (pn: string) => (pn === POSTER_PN ? POSTER_LID : null),
					getLIDsForPNs: async () => []
				},
				validateSession: async () => ({ exists: true }),
				encryptMessage: async ({ jid, data }: { jid: string; data: Uint8Array }) => ({
					type: (pkmsgFor && jid === pkmsgFor ? 'pkmsg' : 'msg') as 'pkmsg' | 'msg',
					ciphertext: data
				}),
				encryptGroupMessage: async () => {
					groupEncryptCalls += 1
					return { ciphertext: new Uint8Array([1]), senderKeyDistributionMessage: new Uint8Array([9, 9]) }
				},
				hasSenderKey: async () => true,
				getSenderKeyDistributionMessage: async () => new Uint8Array([9, 9])
			} as unknown as typeof repo
		}
	} as SocketConfig)
	const ws = sock.ws as unknown as FakeSocketClient
	const devices = sock.userDevicesCache as unknown as { set: (key: string, value: unknown) => Promise<void> }
	await devices.set('100000000001', [
		{ user: '100000000001', device: 0, server: 'lid' },
		{ user: '100000000001', device: 1, server: 'lid' },
		{ user: '100000000001', device: 2, server: 'lid' }
	])
	await devices.set('200000000002', [
		{ user: '200000000002', device: 0, server: 'lid' },
		{ user: '200000000002', device: 3, server: 'lid' },
		{ user: '200000000002', device: 99, server: 'hosted.lid' }
	])
	await devices.set('33333333333', [{ user: '33333333333', device: 0, server: 's.whatsapp.net' }])

	return {
		sock,
		groupEncryptCalls: () => groupEncryptCalls,
		messageStanzas: async () =>
			(await Promise.all(ws.sent.map(decodeSentFrame))).filter(node => node.tag === 'message'),
		teardown: async () => {
			await sock.end(undefined)
			await clear()
		}
	}
}

describe('status reactions (status@broadcast)', () => {
	it('sends a status like pairwise to the poster and own other devices with empty skmsg and add_on meta', async () => {
		const { sock, groupEncryptCalls, messageStanzas, teardown } = await setup()
		const statusKey = {
			remoteJid: 'status@broadcast',
			fromMe: false,
			id: 'STATUS_1',
			participant: '200000000002:3@lid'
		}

		await sock.sendMessage('status@broadcast', {
			react: { text: '\u{1F49A}', key: statusKey }
		})

		expect(groupEncryptCalls()).toBe(0)
		const stanzas = await messageStanzas()
		expect(stanzas).toHaveLength(1)

		const stanza = stanzas[0]!
		expect(stanza.tag).toBe('message')
		expect(stanza.attrs).toMatchObject({ to: 'status@broadcast', type: 'reaction' })
		expect(stanza.attrs.phash).toBeUndefined()

		// Empty skmsg <enc> matching WAWebSendMsgCreateFanoutStanza / WAWebStatusPublishRequestArgs
		const topEnc = getBinaryNodeChild(stanza, 'enc')
		expect(topEnc).toEqual({ tag: 'enc', attrs: { v: '2', type: 'skmsg' } })
		expect(getBinaryNodeChildBuffer(stanza, 'enc')).toBeUndefined()

		// <meta content_type="add_on"/>
		expect(getBinaryNodeChild(stanza, 'meta')?.attrs).toEqual({ content_type: 'add_on' })

		// Pairwise <participants>: poster non-hosted devices + own other devices (not self device 1, not hosted 99)
		const toNodes = getBinaryNodeChildren(getBinaryNodeChild(stanza, 'participants'), 'to')
		const toJids = toNodes.map(n => n.attrs.jid).sort()
		expect(toJids).toEqual(['100000000001:2@lid', '100000000001@lid', '200000000002:3@lid', '200000000002@lid'])

		// Poster devices receive plain ReactionMessage with normalized participant (no :3 device suffix)
		const posterEnc = getBinaryNodeChild(toNodes.find(n => n.attrs.jid === '200000000002@lid'), 'enc')
		expect(posterEnc?.attrs).toEqual({ v: '2', type: 'msg', 'decrypt-fail': 'hide' })
		const posterPayload = decodeEncrypted(posterEnc)
		expect(posterPayload.senderKeyDistributionMessage).toBeNull()
		expect(posterPayload.deviceSentMessage).toBeNull()
		expect(posterPayload.reactionMessage?.text).toBe('\u{1F49A}')
		expect(posterPayload.reactionMessage?.key).toMatchObject({
			remoteJid: 'status@broadcast',
			fromMe: false,
			id: 'STATUS_1',
			participant: POSTER_LID
		})
		// Caller's key object must not be mutated
		expect(statusKey.participant).toBe('200000000002:3@lid')

		// Own other devices receive DeviceSentMessage targeting status@broadcast
		const ownEnc = getBinaryNodeChild(toNodes.find(n => n.attrs.jid === '100000000001@lid'), 'enc')
		expect(ownEnc?.attrs).toEqual({ v: '2', type: 'msg', 'decrypt-fail': 'hide' })
		const ownPayload = decodeEncrypted(ownEnc)
		expect(ownPayload.deviceSentMessage?.destinationJid).toBe('status@broadcast')
		expect(ownPayload.deviceSentMessage?.message?.reactionMessage?.text).toBe('\u{1F49A}')

		await teardown()
	})

	it('resolves a PN participant to its LID for fanout and falls back to PN when unmapped', async () => {
		const { sock, messageStanzas, teardown } = await setup()

		await sock.sendMessage('status@broadcast', {
			react: {
				text: '\u{1F49A}',
				key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_PN', participant: POSTER_PN }
			}
		})

		let stanzas = await messageStanzas()
		const mappedToJids = getBinaryNodeChildren(getBinaryNodeChild(stanzas[0]!, 'participants'), 'to')
			.map(n => n.attrs.jid)
			.sort()
		expect(mappedToJids).toEqual(['100000000001:2@lid', '100000000001@lid', '200000000002:3@lid', '200000000002@lid'])

		await sock.sendMessage('status@broadcast', {
			react: {
				text: '',
				key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_UNMAPPED', participant: UNMAPPED_PN }
			}
		})

		stanzas = await messageStanzas()
		const unmappedToJids = getBinaryNodeChildren(getBinaryNodeChild(stanzas[1]!, 'participants'), 'to')
			.map(n => n.attrs.jid)
			.sort()
		expect(unmappedToJids).toEqual(['100000000001:2@lid', '100000000001@lid', '33333333333@s.whatsapp.net'])

		await teardown()
	})

	it('includes device-identity when any pairwise encryption produces a pkmsg', async () => {
		const { sock, messageStanzas, teardown } = await setup({ pkmsgFor: '200000000002@lid' })

		await sock.sendMessage('status@broadcast', {
			react: {
				text: '\u{1F49A}',
				key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_PK', participant: POSTER_LID }
			}
		})

		const stanzas = await messageStanzas()
		expect(getBinaryNodeChild(stanzas[0]!, 'device-identity')).toBeDefined()

		await teardown()
	})

	it('targets only own other devices when reacting to own status', async () => {
		const { sock, messageStanzas, teardown } = await setup()

		await sock.sendMessage('status@broadcast', {
			react: {
				text: '\u{1F49A}',
				key: { remoteJid: 'status@broadcast', fromMe: true, id: 'MY_STATUS_1' }
			}
		})

		const stanzas = await messageStanzas()
		const stanza = stanzas[0]!
		const toJids = getBinaryNodeChildren(getBinaryNodeChild(stanza, 'participants'), 'to')
			.map(n => n.attrs.jid)
			.sort()
		expect(toJids).toEqual(['100000000001:2@lid', '100000000001@lid'])

		await teardown()
	})

	it('falls back to statusJidList if key.participant is omitted and rejects when no target is available', async () => {
		const { sock, messageStanzas, teardown } = await setup()

		await sock.sendMessage(
			'status@broadcast',
			{ react: { text: '\u{1F49A}', key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_2' } } },
			{ statusJidList: [POSTER_PN] }
		)

		const stanzas = await messageStanzas()
		const toJids = getBinaryNodeChildren(getBinaryNodeChild(stanzas[0]!, 'participants'), 'to')
			.map(n => n.attrs.jid)
			.sort()
		expect(toJids).toEqual(['100000000001:2@lid', '100000000001@lid', '200000000002:3@lid', '200000000002@lid'])

		await expect(
			sock.sendMessage('status@broadcast', {
				react: { text: '\u{1F49A}', key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_3' } }
			})
		).rejects.toMatchObject({ output: { statusCode: 400 } })

		await teardown()
	})

	it('resends a status reaction retry directly to status@broadcast with participant and no SKDM', async () => {
		const { sock, messageStanzas, teardown } = await setup()
		const reactionMsg: proto.IMessage = {
			reactionMessage: {
				key: { remoteJid: 'status@broadcast', fromMe: false, id: 'STATUS_1', participant: POSTER_LID },
				text: '\u{1F49A}',
				senderTimestampMs: 1_700_000_000_000
			}
		}

		await sock.relayMessage('status@broadcast', reactionMsg, {
			messageId: 'REACT_1',
			participant: { jid: '200000000002:0@lid', count: 1 }
		})

		const stanzas = await messageStanzas()
		const stanza = stanzas[0]!
		expect(stanza.attrs).toMatchObject({
			id: 'REACT_1',
			to: 'status@broadcast',
			participant: '200000000002@lid',
			type: 'reaction'
		})
		expect(getBinaryNodeChild(stanza, 'meta')?.attrs).toEqual({ content_type: 'add_on' })
		const enc = getBinaryNodeChild(stanza, 'enc')
		expect(enc?.attrs).toMatchObject({ v: '2', type: 'msg', count: '1' })
		const payload = decodeEncrypted(enc)
		expect(payload.senderKeyDistributionMessage).toBeNull()
		expect(payload.reactionMessage?.text).toBe('\u{1F49A}')

		await teardown()
	})
})
