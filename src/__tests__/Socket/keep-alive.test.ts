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
		// Decoding them as a binary node can start a real zlib inflate on the protobuf bytes.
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

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const waitForClose = async (updates: Partial<ConnectionState>[], timeoutMs: number) => {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline && !updates.some(u => u.connection === 'close')) {
		await sleep(20)
	}

	return updates.find(u => u.connection === 'close')
}

const setup = async (config: Partial<SocketConfig> = {}) => {
	const { state, clear } = await makeSession()
	state.creds.me = { id: '15550000001:1@s.whatsapp.net', name: 'Test User' }
	const sock = makeSocket({
		...DEFAULT_CONNECTION_CONFIG,
		auth: state,
		keepAliveIntervalMs: 60,
		defaultQueryTimeoutMs: 120,
		...config
	} as SocketConfig)
	const ws = sock.ws as unknown as FakeSocketClient
	const updates: Partial<ConnectionState>[] = []
	sock.ev.on('connection.update', update => updates.push(update))

	const deliver = (frame: BinaryNode) => {
		nextFrames = [frame]
		ws.emit('message', Buffer.alloc(0))
	}

	const openConnection = async () => {
		ws.emit('open')
		await sleep(20)
	}

	return {
		sock,
		ws,
		updates,
		deliver,
		openConnection,
		teardown: async () => {
			await sock.end(undefined)
			await clear()
		}
	}
}

const isPingIq = (node: BinaryNode) => node.tag === 'iq' && node.attrs.type === 'get' && node.attrs.xmlns === 'w:p'

describe('keep-alive ping handling', () => {
	it('closes the connection when sending a keep-alive ping fails with a write error', async () => {
		const { ws, updates, openConnection, teardown } = await setup({
			keepAliveIntervalMs: 60,
			defaultQueryTimeoutMs: 5000
		})
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				cb?.(new Error('write ECONNRESET'))
				return true
			}

			return false
		}

		try {
			await openConnection()
			const closeUpdate = await waitForClose(updates, 5000)
			expect(closeUpdate).toBeDefined()
			expect((closeUpdate?.lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode).toBe(
				DisconnectReason.connectionLost
			)
		} finally {
			await teardown()
		}
	})

	it('closes the connection when pings go unanswered while other frames still arrive', async () => {
		const { ws, updates, deliver, openConnection, teardown } = await setup({
			keepAliveIntervalMs: 60,
			defaultQueryTimeoutMs: undefined
		} as Partial<SocketConfig>)
		const refresher = setInterval(() => {
			if (ws.isOpen) {
				deliver({ tag: 'presence', attrs: { from: '15550000002@s.whatsapp.net', type: 'available' } })
			}
		}, 25)
		try {
			await openConnection()
			// the ping timeout is the interval plus 5 seconds
			const closeUpdate = await waitForClose(updates, 12_000)
			expect(closeUpdate).toBeDefined()
			expect((closeUpdate?.lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode).toBe(
				DisconnectReason.connectionLost
			)
		} finally {
			clearInterval(refresher)
			await teardown()
		}
	}, 20_000)

	it.each(['result', 'error'])('keeps a quiet connection open while pings get a %s reply', async type => {
		let pingsAnswered = 0
		const { ws, updates, deliver, openConnection, teardown } = await setup({
			keepAliveIntervalMs: 50,
			defaultQueryTimeoutMs: 100
		})
		ws.onSentNode = (node, cb) => {
			if (isPingIq(node)) {
				cb?.()
				pingsAnswered += 1
				queueMicrotask(() => {
					deliver({
						tag: 'iq',
						attrs: { from: 's.whatsapp.net', type, id: node.attrs.id!, t: '1700000000' },
						content:
							type === 'error'
								? [{ tag: 'error', attrs: { code: '503', text: 'service-unavailable' } }]
								: undefined
					})
				})
				return true
			}

			return false
		}

		try {
			await openConnection()
			await sleep(240)

			expect(pingsAnswered).toBeGreaterThanOrEqual(1)
			expect(updates.find(u => u.connection === 'close')).toBeUndefined()
		} finally {
			await teardown()
		}
	})

	it('ignores a stale ping failure after the connection has ended', async () => {
		let onFirstPing!: () => void
		const firstPingSent = new Promise<void>(resolve => {
			onFirstPing = resolve
		})
		let releaseFirstPingError: (() => void) | undefined
		const { ws, updates, deliver, openConnection, teardown } = await setup({
			keepAliveIntervalMs: 120,
			defaultQueryTimeoutMs: 5000
		})
		ws.onSentNode = (node, cb) => {
			if (!isPingIq(node)) return false
			// answer the ping but hold its write callback, so the late failure is what reaches the handler
			releaseFirstPingError = () => cb?.(new Error('stale write failure'))
			queueMicrotask(() => {
				deliver({
					tag: 'iq',
					attrs: { from: 's.whatsapp.net', type: 'result', id: node.attrs.id!, t: '1700000000' }
				})
				onFirstPing()
			})
			return true
		}

		try {
			await openConnection()
			await firstPingSent
			expect(releaseFirstPingError).toBeDefined()
			// let the answered ping's response listener finish before ending the connection
			await sleep(0)

			await teardown()
			const closesAfterEnd = updates.filter(u => u.connection === 'close').length
			expect(closesAfterEnd).toBe(1)

			// Now fail the old ping's send callback; it must not emit a second close.
			releaseFirstPingError!()
			await sleep(60)

			expect(updates.filter(u => u.connection === 'close')).toHaveLength(closesAfterEnd)
		} finally {
			await teardown()
		}
	})
})


describe('server-initiated urn:xmpp:ping', () => {
	it('replies with an iq result matching the server ping id and sender', async () => {
		const { ws, teardown } = await setup({ keepAliveIntervalMs: 60_000, defaultQueryTimeoutMs: 5000 })
		const sent: BinaryNode[] = []
		ws.onSentNode = (node, cb) => {
			sent.push(node)
			cb?.()
			return true
		}
		try {
			ws.emit('CB:iq,xmlns:urn:xmpp:ping', {
				tag: 'iq',
				attrs: { id: 'ping-1', type: 'get', from: 's.whatsapp.net', xmlns: 'urn:xmpp:ping' }
			})
			await sleep(20)

			const reply = sent.find(node => node.tag === 'iq' && node.attrs.id === 'ping-1' && node.attrs.type === 'result')
			expect(reply).toBeDefined()
			expect(reply!.attrs.to).toBe('s.whatsapp.net')
		} finally {
			await teardown()
		}
	})
})
