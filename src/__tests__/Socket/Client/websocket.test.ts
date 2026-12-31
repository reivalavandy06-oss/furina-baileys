import { jest } from '@jest/globals'
import { createHash } from 'crypto'
import { EventEmitter } from 'events'
import * as http from 'http'
import type { AddressInfo } from 'net'
import { WebSocketClient } from '../../../Socket/Client/websocket'
import type { Duplex } from 'stream'
import type { SocketConfig } from '../../../Types'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

describe('WebSocketClient', () => {
	it.each(['close', 'terminate'] as const)('rejects close() and cleans up when %s throws', async method => {
		const client = new WebSocketClient(new URL('ws://localhost/ws/chat'), {
			connectTimeoutMs: 20_000
		} as SocketConfig)
		const error = new Error('transport failed')
		const socket = Object.assign(new EventEmitter(), {
			readyState: 1,
			close: jest.fn(),
			terminate: jest.fn()
		})
		socket[method].mockImplementation(() => {
			throw error
		})
		Object.assign(client, { socket })
		jest.useFakeTimers()
		try {
			const rejected = expect(client.close()).rejects.toBe(error)
			jest.runOnlyPendingTimers()
			await rejected
			expect(socket.listenerCount('close')).toBe(0)
			expect(socket.terminate).toHaveBeenCalledTimes(1)
		} finally {
			jest.useRealTimers()
		}
	})

	let server: http.Server | undefined

	afterEach(async () => {
		if (server) {
			await new Promise(resolve => server?.close(resolve))
			server = undefined
		}
	})

	it.each([
		['a Headers instance', new Headers({ 'X-Trace': 'trace-1' })],
		['a list of pairs', [['X-Trace', 'trace-1']] as [string, string][]],
		['a plain object', { 'X-Trace': 'trace-1' }]
	])('sends the configured headers given as %s', async (_, headers) => {
		server = http.createServer()
		const received = new Promise<http.IncomingHttpHeaders>(resolve => {
			server!.on('upgrade', (req, socket) => {
				resolve(req.headers)
				socket.destroy()
			})
		})
		await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
		const { port } = server.address() as AddressInfo
		const client = new WebSocketClient(new URL(`ws://127.0.0.1:${port}/ws/chat`), {
			connectTimeoutMs: 20_000,
			options: { headers }
		} as SocketConfig)
		client.on('error', () => {})
		client.connect()

		expect(await received).toMatchObject({ 'x-trace': 'trace-1', origin: 'https://web.whatsapp.com' })
	})

	it('terminates and resolves close() promptly when a peer stops answering close frames', async () => {
		const peerSockets: Duplex[] = []
		server = http.createServer()
		server.on('upgrade', (req, socket) => {
			peerSockets.push(socket)
			const key = req.headers['sec-websocket-key']
			const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64')
			socket.write(
				'HTTP/1.1 101 Switching Protocols\r\n' +
					'Upgrade: websocket\r\n' +
					'Connection: Upgrade\r\n' +
					`Sec-WebSocket-Accept: ${accept}\r\n\r\n`
			)
			// Blackhole the server side: never reply to WebSocket close frames
			socket.pause()
		})
		await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
		const { port } = server.address() as AddressInfo

		const client = new WebSocketClient(new URL(`ws://127.0.0.1:${port}/ws/chat`), {
			connectTimeoutMs: 20_000
		} as SocketConfig)

		try {
			await new Promise<void>((resolve, reject) => {
				client.once('open', resolve)
				client.once('error', reject)
				client.connect()
			})

			const started = Date.now()
			let timer: ReturnType<typeof setTimeout> | undefined
			try {
				await Promise.race([
					client.close(),
					new Promise<never>((_, reject) => {
						timer = setTimeout(() => reject(new Error('close() stalled waiting for dead peer')), 4_000)
					})
				])
			} finally {
				clearTimeout(timer)
			}

			expect(Date.now() - started).toBeLessThan(4_000)
			expect(client.isClosed).toBe(true)
		} finally {
			for (const s of peerSockets) s.destroy()
		}
	})

	it('removes forwarding listeners from the underlying socket after close()', async () => {
		const client = new WebSocketClient(new URL('ws://localhost/ws/chat'), {
			connectTimeoutMs: 20_000
		} as SocketConfig)
		const fakeWs = Object.assign(new EventEmitter(), {
			readyState: 1,
			close: () => {
				fakeWs.readyState = 3
				fakeWs.emit('close')
			},
			terminate: () => {
				fakeWs.readyState = 3
			}
		})
		fakeWs.on('message', () => {})
		fakeWs.on('error', () => {})
		Object.assign(client, { socket: fakeWs })

		expect(fakeWs.eventNames().length).toBeGreaterThan(0)
		await client.close()
		expect(fakeWs.eventNames()).toEqual([])
	})

	it('fails send without a socket instead of throwing', () => {
		const client = new WebSocketClient(new URL('ws://127.0.0.1/ws/chat'), {
			connectTimeoutMs: 20_000
		} as SocketConfig)
		const error = new Error('not called')
		let got: Error | undefined
		const ok = client.send('hello', err => {
			got = err
		})
		expect(ok).toBe(false)
		expect(got).toBeInstanceOf(Error)
		expect(error.message).toBe('not called')
	})
})
