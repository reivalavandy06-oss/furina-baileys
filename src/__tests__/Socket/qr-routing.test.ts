import { jest } from '@jest/globals'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
import type { BinaryNode } from '../../WABinary'

let instances: FakeSocketClient[] = []

class FakeSocketClient extends AbstractSocketClient {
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
	send(_data: Uint8Array | string, cb?: (err?: Error) => void) {
		cb?.()
		return true
	}
	constructor(url: URL, config: SocketConfig) {
		super(url, config)
		instances.push(this)
	}
}

jest.unstable_mockModule('../../Utils/noise-handler', () => ({
	verifyNoiseCertificateChain: () => {},
	makeNoiseHandler: () => ({
		encodeFrame: (data: Uint8Array) => data,
		decrypt: (data: Uint8Array) => data,
		encrypt: (data: Uint8Array) => data,
		authenticate: () => {},
		mixIntoKey: () => {},
		processHandshake: () => new Uint8Array(),
		finishInit: async () => {},
		decodeFrame: async () => {}
	})
}))

jest.unstable_mockModule('../../Socket/Client', () => ({
	AbstractSocketClient,
	WebSocketClient: FakeSocketClient
}))

const { DEFAULT_CONNECTION_CONFIG } = await import('../../Defaults')
const { default: makeWASocket } = await import('../../Socket')
const { makeSession } = await import('../TestUtils/session')

const pairDevice = (): BinaryNode => ({
	tag: 'iq',
	attrs: { id: 'pair-1', type: 'set', from: 's.whatsapp.net' },
	content: [
		{
			tag: 'pair-device',
			attrs: {},
			content: [{ tag: 'ref', attrs: {}, content: Buffer.from('ref-1') }]
		}
	]
})

describe('edge routing', () => {
	const endpoint = 'wss://web.whatsapp.com/ws/chat'
	it.each([
		[endpoint, ['-_8H']],
		[`${endpoint}?ED=explicit`, ['explicit']],
		['wss://example.org/ws/chat', []],
		['ws://web.whatsapp.com/ws/chat', []]
	] as const)('handles the stored route for %s without mutating the input', async (href, expected) => {
		const { state, clear } = await makeSession()
		state.creds.routingInfo = Buffer.from([251, 255, 7])
		const url = new URL(href)
		const sock = makeWASocket({ ...DEFAULT_CONNECTION_CONFIG, auth: state, waWebSocketUrl: url })
		try {
			expect(sock.ws.url.searchParams.getAll('ED')).toEqual(expected)
			expect(url.href).toBe(href)
		} finally {
			await sock.end(undefined)
			await clear()
		}
	})
})

describe('closing the socket when the QR arrives', () => {
	it('leaves no timer for the next QR behind', async () => {
		const { state, clear } = await makeSession()
		state.creds.me = { id: '15550000001:1@s.whatsapp.net', name: 'Test' }
		const sock = makeWASocket({ ...DEFAULT_CONNECTION_CONFIG, auth: state })
		const ws = instances.at(-1)!
		const timers = jest.spyOn(globalThis, 'setTimeout')
		const cleared = jest.spyOn(globalThis, 'clearTimeout')
		try {
			sock.ev.on('connection.update', ({ qr }) => {
				if (qr) void sock.end(undefined)
			})
			ws.emit('CB:iq,type:set,pair-device', pairDevice())
			await new Promise(resolve => setTimeout(resolve, 20))

			const qrTimers = timers.mock.calls.flatMap(([, ms], i) => (ms === 60_000 ? [timers.mock.results[i]!.value] : []))
			expect(qrTimers).toHaveLength(1)
			expect(cleared.mock.calls.map(([timer]) => timer)).toContain(qrTimers[0])
		} finally {
			timers.mockRestore()
			cleared.mockRestore()
			await sock.end(undefined)
			await clear()
		}
	})
})
