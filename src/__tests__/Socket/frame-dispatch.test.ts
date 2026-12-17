import { jest } from '@jest/globals'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { SocketConfig } from '../../Types'
import type { BinaryNode } from '../../WABinary'

let decodeFrameImpl: (
	data: Buffer,
	onFrame: (frame: Uint8Array | BinaryNode) => void
) => Promise<void> | void = async () => {}

class FakeSocketClient extends AbstractSocketClient {
	static instances: FakeSocketClient[] = []
	private closed = false
	closeCalls = 0

	constructor(url: URL, config: SocketConfig) {
		super(url, config)
		FakeSocketClient.instances.push(this)
	}

	get isOpen() {
		return !this.closed
	}

	get isClosed() {
		return this.closed
	}

	get isClosing() {
		return false
	}

	get isConnecting() {
		return false
	}

	connect() {}

	close() {
		this.closeCalls++
		this.closed = true
	}

	send(_str: Uint8Array | string, cb?: (err?: Error) => void) {
		cb?.()
		return true
	}
}

const mockNoiseHandler = () => ({
	encrypt: (data: Uint8Array | Buffer) => data,
	decrypt: (data: Uint8Array | Buffer) => data,
	authenticate: () => {},
	mixIntoKey: () => {},
	finishInit: async () => {},
	processHandshake: () => new Uint8Array(),
	encodeFrame: (data: Uint8Array | Buffer) => data,
	decodeFrame: async (data: Buffer, onFrame: (frame: Uint8Array | BinaryNode) => void) => {
		await decodeFrameImpl(data, onFrame)
	}
})

jest.unstable_mockModule('../../Socket/Client', () => ({
	WebSocketClient: FakeSocketClient
}))

jest.unstable_mockModule('../../Utils/noise-handler', () => ({
	makeNoiseHandler: mockNoiseHandler
}))

const { makeSocket } = await import('../../Socket/socket')
const { makeChatsSocket } = await import('../../Socket/chats')
const { DEFAULT_CONNECTION_CONFIG } = await import('../../Defaults')
const { credentials } = await import('../Utils/auth/fault-adapters')
const { default: logger } = await import('../../Utils/logger')

const openSockets: Array<{ end: (error: Error | undefined) => Promise<void> }> = []

const makeConfig = (): SocketConfig => {
	const creds = credentials('stanza-isolation')
	creds.nextPreKeyId = 1
	creds.firstUnuploadedPreKeyId = 1
	const silent = logger.child({})
	silent.level = 'silent'
	return {
		...DEFAULT_CONNECTION_CONFIG,
		auth: {
			creds,
			keys: {
				get: async () => ({}),
				set: async () => undefined
			}
		},
		logger: silent,
		transactionOpts: { maxCommitRetries: 1, delayBetweenTriesMs: 0 }
	}
}

const openSocket = () => {
	const sock = makeSocket(makeConfig())
	openSockets.push(sock)
	return sock
}

const openChatsSocket = () => {
	const sock = makeChatsSocket(makeConfig())
	openSockets.push(sock)
	return sock
}

const flush = () => new Promise<void>(resolve => setImmediate(resolve))

describe('socket frame dispatch isolation', () => {
	beforeEach(() => {
		FakeSocketClient.instances.length = 0
		decodeFrameImpl = async () => {}
	})

	afterEach(async () => {
		for (const sock of openSockets.splice(0)) {
			await sock.end(undefined)
		}
	})

	it('continues dispatching later frame events when an earlier listener throws synchronously', async () => {
		const sock = openSocket()
		const seen: string[] = []
		sock.ws.on('frame', () => {
			throw new Error('sync listener failed')
		})
		sock.ws.on('TAG:msg-1', () => seen.push('tag'))
		sock.ws.on('CB:iq', () => seen.push('callback'))

		const frame: BinaryNode = {
			tag: 'iq',
			attrs: { id: 'msg-1', type: 'get' },
			content: []
		}
		decodeFrameImpl = (_data, onFrame) => {
			onFrame(frame)
		}

		sock.ws.emit('message', Buffer.from('frame'))
		await flush()
		expect(seen).toEqual(['tag', 'callback'])
	})

	it('routes async listener rejections to onListenerError without unhandled rejection', async () => {
		const client = new FakeSocketClient(new URL('wss://example.test'), DEFAULT_CONNECTION_CONFIG)
		const rejection = new Error('async listener failed')
		const captured: Array<{ err: unknown; event: string | symbol }> = []
		const unhandled: unknown[] = []
		client.onListenerError = (err, event) => {
			captured.push({ err, event })
		}
		const onUnhandledRejection = (reason: unknown) => {
			unhandled.push(reason)
		}
		process.on('unhandledRejection', onUnhandledRejection)
		try {
			client.on('frame', async () => {
				throw rejection
			})
			client.emit('frame', new Uint8Array())
			await flush()
			expect(captured).toHaveLength(1)
			expect(captured[0]?.err).toBe(rejection)
			expect(captured[0]?.event).toBe('frame')
			expect(unhandled).toEqual([])
		} finally {
			process.removeListener('unhandledRejection', onUnhandledRejection)
			client.removeAllListeners()
		}
	})

	it('ends the connection when frame decoding fails', async () => {
		const sock = openSocket()
		decodeFrameImpl = async () => {
			throw new Error('decode failed')
		}

		sock.ws.emit('message', Buffer.from('broken-frame'))
		const client = FakeSocketClient.instances[FakeSocketClient.instances.length - 1]
		expect(client).toBeDefined()
		const deadline = Date.now() + 2000
		while (client!.closeCalls === 0 && Date.now() < deadline) {
			await new Promise<void>(resolve => setTimeout(resolve, 10))
		}
		expect(client!.closeCalls).toBe(1)
		expect(client!.isClosed).toBe(true)
	})

	it('does not throw for CB:chatstate with empty content', async () => {
		const sock = openChatsSocket()
		const updates: unknown[] = []
		sock.ev.on('presence.update', update => updates.push(update))

		const node: BinaryNode = {
			tag: 'chatstate',
			attrs: { from: '123@s.whatsapp.net' },
			content: []
		}
		expect(() => sock.ws.emit('CB:chatstate', node)).not.toThrow()
		expect(updates).toEqual([])
	})

	it('still emits presence updates for non-empty chatstate content', async () => {
		const sock = openChatsSocket()
		const updates: unknown[] = []
		sock.ev.on('presence.update', update => updates.push(update))

		const node: BinaryNode = {
			tag: 'chatstate',
			attrs: { from: '123@s.whatsapp.net' },
			content: [{ tag: 'composing', attrs: {} }]
		}
		sock.ws.emit('CB:chatstate', node)
		expect(updates).toHaveLength(1)
	})
})
