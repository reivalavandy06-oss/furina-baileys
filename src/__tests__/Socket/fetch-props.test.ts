import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { AuthenticationCreds, SocketConfig } from '../../Types'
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
const { decodeBinaryNode, getBinaryNodeChild, S_WHATSAPP_NET } = await import('../../WABinary')

const decodeSentFrame = async (frame: Uint8Array): Promise<BinaryNode> => {
	for (const introSize of [0, 4]) {
		const length = (frame[introSize]! << 16) | (frame[introSize + 1]! << 8) | frame[introSize + 2]!
		if (length === frame.length - introSize - 3) {
			return decodeBinaryNode(Buffer.from(frame.subarray(introSize + 3)))
		}
	}

	throw new Error('unrecognised frame')
}

const pause = () => new Promise(resolve => setTimeout(resolve, 10))

const waitFor = async (check: () => boolean) => {
	for (let i = 0; i < 200; i++) {
		if (check()) return
		await pause()
	}
	throw new Error('timed out waiting for the props query')
}

const makePropsChildren = (entries: Array<Record<string, string | undefined>>): BinaryNode[] =>
	entries.map(entry => ({
		tag: 'prop',
		attrs: Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined)) as Record<string, string>
	}))

const VALUES = {
	'10518': '0',
	'9666': '1',
	'14303': '1'
}

const savedAtStart = {
	privacyTokenOn1to1: false,
	profilePicPrivacyToken: true,
	lidTrustedTokenIssueToLid: true
}

const openSockets: Array<{ end: (error: Error | undefined) => void }> = []

const login = async (saved: AuthenticationCreds['serverProps'] | undefined, answer: BinaryNode) => {
	const creds = initAuthCreds()
	creds.me = { id: '15551234567:1@s.whatsapp.net', lid: '100000000000001:1@lid', name: 'Test' }
	creds.registered = true
	creds.lastPropHash = 'old'
	creds.serverProps = saved
	const updates: Array<Partial<AuthenticationCreds>> = []
	let asked: BinaryNode | undefined
	const sock = makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never,
		fireInitQueries: true,
		syncFullHistory: false,
		shouldSyncHistoryMessage: () => false,
		markOnlineOnConnect: false,
		logger: P({ level: 'silent' })
	})
	openSockets.push(sock)
	const atStart = { ...sock.serverProps }
	sock.ev.on('creds.update', update => updates.push(update))
	const ws = sock.ws as unknown as FakeSocketClient
	ws.sent = []
	;(ws as unknown as { __respond?: (client: FakeSocketClient, bytes: Uint8Array) => void }).__respond = (client, bytes) => {
		void decodeSentFrame(bytes).then(node => {
			const { id, xmlns } = node.attrs
			if (node.tag !== 'iq' || !id) return
			let content: BinaryNode[] = []
			if (xmlns === 'abt') {
				asked = getBinaryNodeChild(node, 'props')
				content = [answer]
			} else if (xmlns === 'encrypt') {
				content = getBinaryNodeChild(node, 'digest')
					? [{ tag: 'digest', attrs: {} }]
					: [{ tag: 'count', attrs: { value: '800' } }]
			}
			client.emit(`TAG:${id}`, {
				tag: 'iq',
				attrs: { from: S_WHATSAPP_NET, type: 'result', id },
				content
			})
		})
	}

	ws.emit('CB:success', { tag: 'success', attrs: { lid: '100000000000001:1@lid', t: '1700000000' } })
	await waitFor(() => !!asked)
	await pause()

	return { sock, creds, updates, asked: asked!, atStart }
}

afterEach(() => {
	for (const sock of openSockets.splice(0)) {
		sock.end(undefined)
	}
})

describe('fetchProps on login init', () => {
	describe('after a reconnect', () => {
		it('keeps the values when the server says nothing changed', async () => {
			const { sock, asked, atStart, updates } = await login(
				{ hash: 'old', values: VALUES },
				{ tag: 'props', attrs: { protocol: '1' }, content: [] }
			)

			expect(atStart).toEqual(savedAtStart)
			expect(asked.attrs.hash).toBe('old')
			expect(sock.serverProps).toEqual(savedAtStart)
			expect(updates.some(update => update.serverProps)).toBe(false)
		})

		it('adds what changed to the saved values', async () => {
			const { sock, creds } = await login(
				{ hash: 'old', values: VALUES },
				{
					tag: 'props',
					attrs: { hash: 'new' },
					content: makePropsChildren([{ config_code: '14303', config_value: '0' }])
				}
			)

			expect(sock.serverProps).toMatchObject({ ...savedAtStart, lidTrustedTokenIssueToLid: false })
			expect(creds.lastPropHash).toBe('new')
			expect(creds.serverProps).toEqual({ hash: 'new', values: { ...VALUES, '14303': '0' } })
		})

		it('normalizes names to codes and accepts the value attributes', async () => {
			const { creds } = await login(
				{ hash: 'old', values: VALUES },
				{
					tag: 'props',
					attrs: { hash: 'new' },
					content: makePropsChildren([
						{ name: 'privacy_token_sending_on_all_1_on_1_messages', value: '1' },
						{ name: 'profile_scraping_privacy_token_in_photo_iq', value: '0' }
					])
				}
			)

			expect(creds.serverProps).toEqual({
				hash: 'new',
				values: { ...VALUES, '10518': '1', '9666': '0' }
			})
		})

		it.each([
			['none were saved', undefined],
			['some are missing', { hash: 'old', values: { '14303': '1' } }],
			['they belong to another hash', { hash: 'older', values: VALUES }]
		])('asks for all values if %s', async (_, saved) => {
			const { sock, asked, creds, updates } = await login(saved, {
				tag: 'props',
				attrs: { hash: 'old' },
				content: makePropsChildren([
					{ config_code: '14303', config_value: '1' },
					{ config_code: '9666', config_value: '0' }
				])
			})

			expect(asked.attrs.hash).toBeUndefined()
			expect(sock.serverProps).toEqual({
				privacyTokenOn1to1: true,
				profilePicPrivacyToken: false,
				lidTrustedTokenIssueToLid: true
			})
			expect(creds.serverProps).toEqual({
				hash: 'old',
				values: { '10518': null, '9666': '0', '14303': '1' }
			})
			expect(updates.some(update => update.serverProps)).toBe(true)
		})
	})
})
