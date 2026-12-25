import * as http from 'http'
import type { AddressInfo } from 'net'
import { WebSocketClient } from '../../../Socket/Client/websocket'
import type { SocketConfig } from '../../../Types'

describe('WebSocketClient', () => {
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
})
