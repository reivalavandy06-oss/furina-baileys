import { randomBytes } from 'crypto'
import { downloadContentFromMessage, getHttpStream } from '../../Utils/messages-media'

describe('media download stream errors', () => {
	let originalFetch: typeof globalThis.fetch

	beforeEach(() => {
		originalFetch = globalThis.fetch
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
	})

	it('propagates source stream errors to the consumer without uncaught exceptions', async () => {
		const body = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new Uint8Array(64))
				controller.error(new Error('socket hang up'))
			}
		})

		globalThis.fetch = (async () => new Response(body)) as typeof fetch

		let uncaught: Error | undefined
		const onUncaughtException = (error: Error) => {
			uncaught = error
		}
		process.once('uncaughtException', onUncaughtException)

		let timer: ReturnType<typeof setTimeout> | undefined
		try {
			const stream = await downloadContentFromMessage(
				{
					mediaKey: randomBytes(32),
					directPath: '/v/test'
				},
				'image'
			)

			const consume = (async () => {
				for await (const _chunk of stream) {
					// drain the decrypted stream
				}
			})()
			// Avoid an unhandled rejection if the timeout wins the race.
			consume.catch(() => {})

			const timeout = new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error('stream did not end')), 2000)
			})

			await expect(Promise.race([consume, timeout])).rejects.toThrow('socket hang up')
			expect(uncaught).toBeUndefined()
		} finally {
			if (timer) {
				clearTimeout(timer)
			}
			process.removeListener('uncaughtException', onUncaughtException)
			globalThis.fetch = originalFetch
		}
	})

	it('passes the AbortSignal to fetch', async () => {
		const controller = new AbortController()
		let fetchInit: RequestInit | undefined

		globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
			fetchInit = init
			return new Response(new Uint8Array([1]))
		}) as typeof fetch

		try {
			const stream = await getHttpStream('https://mmg.whatsapp.net/v/test', {
				signal: controller.signal
			})
			stream.destroy()
			expect(fetchInit?.signal).toBe(controller.signal)
		} finally {
			globalThis.fetch = originalFetch
		}
	})
})
