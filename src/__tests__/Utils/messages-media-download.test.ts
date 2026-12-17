import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import type { DownloadableMessage } from '../../Types'
import { downloadContentFromMessage, getHttpStream, type MediaDownloadOptions } from '../../Utils/messages-media'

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

describe('media download host validation', () => {
	let originalFetch: typeof globalThis.fetch

	beforeEach(() => {
		originalFetch = globalThis.fetch
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
	})

	const mockFetch = () => {
		const calls: string[] = []
		globalThis.fetch = async (input: string | URL | Request) => {
			calls.push(input.toString())
			return new Response(new ReadableStream<Uint8Array>())
		}
		return calls
	}

	const expectRejected = async (
		message: DownloadableMessage,
		expectedMessage: string,
		options?: MediaDownloadOptions
	) => {
		const calls = mockFetch()
		let error: unknown
		try {
			await downloadContentFromMessage(message, 'image', options)
		} catch (caught) {
			error = caught
		}

		expect(error).toBeInstanceOf(Boom)
		expect((error as Boom).output.statusCode).toBe(400)
		expect((error as Boom).message).toBe(expectedMessage)
		expect(calls).toEqual([])
	}

	const expectFetchUrl = async (message: DownloadableMessage, expectedUrl: string, options?: MediaDownloadOptions) => {
		const calls = mockFetch()
		const stream = await downloadContentFromMessage(message, 'image', options)
		try {
			expect(calls).toEqual([expectedUrl])
		} finally {
			stream.destroy()
		}
	}

	it('rejects a directPath starting with // before fetching', async () => {
		await expectRejected({ mediaKey: randomBytes(32), directPath: '//evil.example/x' }, 'Invalid media directPath')
	})

	it('rejects a directPath without a leading slash before fetching', async () => {
		await expectRejected({ mediaKey: randomBytes(32), directPath: 'evil.example/x' }, 'Invalid media directPath')
	})

	it('rejects a directPath starting with @ before fetching', async () => {
		await expectRejected({ mediaKey: randomBytes(32), directPath: '@evil.example/x' }, 'Invalid media directPath')
	})

	it('rejects a foreign URL without fetching', async () => {
		await expectRejected(
			{ mediaKey: randomBytes(32), url: 'https://evil.example/x' },
			'Media URL is not on a WhatsApp media host'
		)
	})

	it('rejects a non-https URL without fetching', async () => {
		await expectRejected(
			{ mediaKey: randomBytes(32), url: 'http://mmg.whatsapp.net/x' },
			'Media URL is not on a WhatsApp media host'
		)
	})

	it('rejects a URL with a port without fetching', async () => {
		await expectRejected(
			{ mediaKey: randomBytes(32), url: 'https://mmg.whatsapp.net:8080/x' },
			'Media URL is not on a WhatsApp media host'
		)
	})

	it('rejects a URL with credentials without fetching', async () => {
		await expectRejected(
			{ mediaKey: randomBytes(32), url: 'https://user:pass@mmg.whatsapp.net/x' },
			'Media URL is not on a WhatsApp media host'
		)
	})

	it('rejects the placeholder host when used as a URL without a directPath', async () => {
		await expectRejected(
			{ mediaKey: randomBytes(32), url: 'https://a.whatsapp.net/x' },
			'Media URL is not on a WhatsApp media host'
		)
	})

	it('uses the default host for a valid directPath when the URL is the placeholder host', async () => {
		await expectFetchUrl(
			{
				mediaKey: randomBytes(32),
				directPath: '/v/test',
				url: 'https://a.whatsapp.net/x'
			},
			'https://mmg.whatsapp.net/v/test'
		)
	})

	it('keeps the trusted host from the URL for a valid directPath', async () => {
		await expectFetchUrl(
			{
				mediaKey: randomBytes(32),
				directPath: '/v/test',
				url: 'https://media-fra3-1.cdn.whatsapp.net/x'
			},
			'https://media-fra3-1.cdn.whatsapp.net/v/test'
		)
	})

	it('uses opts.host for a valid directPath', async () => {
		await expectFetchUrl({ mediaKey: randomBytes(32), directPath: '/v/test' }, 'https://media.example.test/v/test', {
			host: 'media.example.test'
		})
	})

	it('uses the default host for a valid directPath without a URL', async () => {
		await expectFetchUrl({ mediaKey: randomBytes(32), directPath: '/v/test' }, 'https://mmg.whatsapp.net/v/test')
	})

	it('falls back to the default host for a valid directPath when the URL is foreign', async () => {
		await expectFetchUrl(
			{
				mediaKey: randomBytes(32),
				directPath: '/v/test',
				url: 'https://evil.example/x'
			},
			'https://mmg.whatsapp.net/v/test'
		)
	})

	it('allows a trusted https URL without a directPath', async () => {
		await expectFetchUrl(
			{ mediaKey: randomBytes(32), url: 'https://mmg.whatsapp.net/v/test' },
			'https://mmg.whatsapp.net/v/test'
		)
	})

	it('rejects when the built URL host does not match the selected host', async () => {
		await expectRejected({ mediaKey: randomBytes(32), directPath: '/v/test' }, 'Invalid media URL', {
			host: 'media.example.test/path'
		})
	})
})
