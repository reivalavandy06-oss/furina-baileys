import { jest } from '@jest/globals'
import P from 'pino'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig, WAMessage } from '../../Types'

class FakeSocketClient extends AbstractSocketClient {
	open = true
	closed = false
	get isOpen() {
		return this.open
	}
	get isClosed() {
		return this.closed
	}
	get isClosing() {
		return false
	}
	get isConnecting() {
		return !this.open && !this.closed
	}
	connect() {
		this.open = true
		this.closed = false
	}
	async close() {
		if (this.closed) return
		this.open = false
		this.closed = true
		this.emit('close')
	}
	send(_data: Uint8Array | string, cb?: (err?: Error) => void) {
		cb?.()
		return true
	}
}

jest.unstable_mockModule('../../Utils/noise-handler', () => ({
	makeNoiseHandler: () => ({
		encodeFrame: (data: Uint8Array) => data,
		encrypt: (data: Uint8Array) => data,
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
const { initAuthCreds } = await import('../../Utils/auth-utils')

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const setup = () => {
	const creds = initAuthCreds()
	creds.me = { id: '15550000001:1@s.whatsapp.net', name: 'Test User' }
	return makeWASocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: P({ level: 'silent' }),
		markOnlineOnConnect: false,
		keepAliveIntervalMs: 60_000,
		auth: { creds, keys: { get: async () => ({}), set: async () => ({}) } } as never
	} as SocketConfig)
}

describe('events buffered when the connection ends', () => {
	it('releases buffered events before reporting close', async () => {
		const sock = setup()
		const received: string[] = []
		sock.ev.on('messages.upsert', ({ messages }) => {
			received.push(...messages.map(({ key }) => key.id!))
		})
		try {
			await sleep(10)
			sock.ev.emit('messages.upsert', {
				messages: [
					{
						key: { remoteJid: '15550000002@s.whatsapp.net', id: 'BUFFERED_1', fromMe: false },
						message: { conversation: 'hi' },
						messageTimestamp: 1
					} as WAMessage
				],
				type: 'notify'
			})
			expect(received).toEqual([])

			await sock.end(undefined)
			expect(received).toEqual(['BUFFERED_1'])
		} finally {
			await sock.end(undefined).catch(() => undefined)
		}
	})
})
