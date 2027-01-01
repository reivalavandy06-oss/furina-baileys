import { jest } from '@jest/globals'
import { proto } from '../../../WAProto/index.js'
import { AbstractSocketClient } from '../../Socket/Client/types'
import type { ConnectionState, SocketConfig } from '../../Types'
import { type BinaryNode, decodeBinaryNode } from '../../WABinary'

class FakeSocketClient extends AbstractSocketClient {
	open = false
	closed = false
	onSentNode?: (node: BinaryNode, cb?: (err?: Error) => void) => boolean

	constructor(url: URL, config: SocketConfig) {
		super(url, config)
	}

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
	send(data: Uint8Array | string, cb?: (err?: Error) => void) {
		if (typeof data === 'string') {
			cb?.()
			return true
		}

		const buffer = Buffer.from(data)
		// The handshake frames are raw HandshakeMessage protobuf (clientHello field 2 / 0x12,
		// clientFinish field 4 / 0x22), while binary nodes always start with the 0x00 flag byte.
		// Decoding them as a binary node can start a real zlib inflate on the protobuf
		// bytes, which races with fake timers in openAndWaitForFirstPing.
		if (buffer[0] === 0x12 || buffer[0] === 0x22) {
			cb?.()
			if (this.open) {
				queueMicrotask(() => {
					this.emit('frame', proto.HandshakeMessage.encode({ serverHello: {} }).finish())
				})
			}
			return true
		}

		void decodeBinaryNode(buffer)
			.then(node => {
				if (this.onSentNode?.(node, cb)) {
					return
				}

				cb?.()
			})
			.catch(() => {
				cb?.()
				if (this.open) {
					queueMicrotask(() => {
						this.emit('frame', proto.HandshakeMessage.encode({ serverHello: {} }).finish())
					})
				}
			})
		return true
	}
}

let nextFrames: BinaryNode[] = []

jest.unstable_mockModule('../../Utils/noise-handler', () => ({
	makeNoiseHandler: () => ({
		encodeFrame: (data: Uint8Array) => data,
		encrypt: (data: Uint8Array) => data,
		processHandshake: () => new Uint8Array(),
		finishInit: async () => {},
		decodeFrame: async (_data: Uint8Array, onFrame: (frame: BinaryNode) => void) => {
			const frames = nextFrames
			nextFrames = []
			for (const frame of frames) {
				onFrame(frame)
			}
		}
	})
}))

jest.unstable_mockModule('../../Socket/Client', () => ({
	AbstractSocketClient,
	WebSocketClient: FakeSocketClient
}))

const { DEFAULT_CONNECTION_CONFIG } = await import('../../Defaults')
const { makeSocket } = await import('../../Socket/socket')
const { DisconnectReason } = await import('../../Types')
const { makeSession } = await import('../TestUtils/session')

const flush = async (rounds = 12) => {
	for (let i = 0; i < rounds; i++) {
		await jest.advanceTimersByTimeAsync(0)
	}
}

const isPingIq = (node: BinaryNode) => node.tag === 'iq' && node.attrs.type === 'get' && node.attrs.xmlns === 'w:p'

const setup = async (config: Partial<SocketConfig> = {}) => {
	const { state, clear } = await makeSession()
	state.creds.me = { id: '15550000001:1@s.whatsapp.net', name: 'Test User' }
	const logs: string[] = []
	const logger = {
		level: 'silent',
		child: () => logger,
		trace: () => {},
		debug: () => {},
		info: (a: unknown, b?: unknown) =>
			logs.push(typeof b === 'string' ? b : String((a as { msg?: string })?.msg ?? '')),
		warn: () => {},
		error: (a: unknown, b?: unknown) =>
			logs.push(`ERR ${typeof b === 'string' ? b : String((a as { msg?: string })?.msg ?? '')}`),
		fatal: () => {}
	}
	const sock = makeSocket({
		...DEFAULT_CONNECTION_CONFIG,
		logger: logger,
		auth: state,
		keepAliveIntervalMs: 1000,
		defaultQueryTimeoutMs: 5000,
		...config
	})
	const ws = sock.ws as unknown as FakeSocketClient
	const updates: Partial<ConnectionState>[] = []
	sock.ev.on('connection.update', update => updates.push(update))

	const openAndWaitForFirstPing = async (pingCount: { value: number }) => {
		ws.emit('open')
		for (let i = 0; i < 400 && pingCount.value === 0; i++) {
			// let real promise/microtask work (handshake frames) settle before advancing fake timers
			await new Promise(resolve => setImmediate(resolve))
			if (logs.some(entry => entry.includes('error in validating connection'))) {
				throw new Error(`handshake failed: ${logs.slice(-5).join(' | ')}`)
			}
			if (logs.some(entry => entry.includes('logging in') || entry.includes('not logged in'))) {
				await flush(4)
				await jest.advanceTimersByTimeAsync(1000)
				await flush(2)
			}
		}

		if (pingCount.value === 0) {
			throw new Error(`no keep-alive ping observed; logs: ${logs.slice(-8).join(' | ')}`)
		}
	}

	return {
		sock,
		ws,
		updates,
		openAndWaitForFirstPing,
		teardown: async () => {
			await sock.end(undefined)
			await clear()
		}
	}
}

const closeUpdates = (updates: Partial<ConnectionState>[]) => updates.filter(u => u.connection === 'close')

describe('keep-alive failure harness (fake timers)', () => {
	beforeEach(() => {
		jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] })
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	it('maps an unanswered ping timeout to connectionLost (timedOut is not surfaced)', async () => {
		const pingCount = { value: 0 }
		const { ws, updates, openAndWaitForFirstPing, teardown } = await setup()
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				pingCount.value += 1
				cb?.()
				return true
			}

			return false
		}

		try {
			await openAndWaitForFirstPing(pingCount)
			expect(pingCount.value).toBe(1)
			expect(closeUpdates(updates)).toHaveLength(0)

			// waitForMessage timeout is keepAliveIntervalMs + 5000 after the ping is sent
			await jest.advanceTimersByTimeAsync(6000)
			await flush()

			const closes = closeUpdates(updates)
			expect(closes).toHaveLength(1)
			const error = closes[0]?.lastDisconnect?.error as { output?: { statusCode?: number }; message?: string }
			expect(error?.output?.statusCode).toBe(DisconnectReason.connectionLost)
			// connectionLost and timedOut share status 408; the keep-alive path maps to connectionLost
			expect(error?.message).toBe('Connection was lost')
		} finally {
			await teardown()
		}
	})

	it('emits a single connectionClosed close when the socket closes mid-ping and ignores the stale ping failure', async () => {
		let heldPingCb: ((err?: Error) => void) | undefined
		const pingCount = { value: 0 }
		const { ws, updates, openAndWaitForFirstPing, teardown } = await setup()
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				pingCount.value += 1
				heldPingCb = cb
				return true
			}

			return false
		}

		try {
			await openAndWaitForFirstPing(pingCount)
			expect(pingCount.value).toBe(1)
			expect(heldPingCb).toBeDefined()

			// server closes the transport while the ping is still in flight
			await ws.close()
			await flush()

			const closes = closeUpdates(updates)
			expect(closes).toHaveLength(1)
			expect((closes[0]?.lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode).toBe(
				DisconnectReason.connectionClosed
			)

			// late write failure for the old ping must not produce a second close
			heldPingCb?.(new Error('stale write failure'))
			await flush()

			// and no keep-alive ping may be scheduled after close
			await jest.advanceTimersByTimeAsync(20_000)
			await flush()

			expect(pingCount.value).toBe(1)
			expect(closeUpdates(updates)).toHaveLength(1)
		} finally {
			await teardown()
		}
	})

	it('clears the keep-alive interval when the socket ends', async () => {
		const pingCount = { value: 0 }
		const { ws, sock, updates, openAndWaitForFirstPing, teardown } = await setup()
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				pingCount.value += 1
				cb?.()
				return true
			}

			return false
		}

		try {
			await openAndWaitForFirstPing(pingCount)
			expect(pingCount.value).toBe(1)
			const pingsBeforeEnd = pingCount.value

			await sock.end(undefined)
			await flush()
			expect(closeUpdates(updates)).toHaveLength(1)

			await jest.advanceTimersByTimeAsync(20_000)
			await flush()

			expect(pingCount.value).toBe(pingsBeforeEnd)
			expect(closeUpdates(updates)).toHaveLength(1)
		} finally {
			await teardown()
		}
	})

	it('does not run two keep-alive intervals when the socket emits open twice', async () => {
		const pingCount = { value: 0 }
		const { ws, openAndWaitForFirstPing, teardown } = await setup()
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				pingCount.value += 1
				cb?.()
				return true
			}

			return false
		}

		try {
			// duplicate open (e.g. revalidation) must replace, not stack, the interval
			await openAndWaitForFirstPing(pingCount)
			await jest.advanceTimersByTimeAsync(1000)
			await flush(2)
			ws.emit('open')
			await flush()
			const before = pingCount.value

			await jest.advanceTimersByTimeAsync(1000)
			await flush(2)
			expect(pingCount.value).toBe(before + 1)
		} finally {
			await teardown()
		}
	})
})
