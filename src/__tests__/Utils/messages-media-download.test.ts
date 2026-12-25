import { jest } from '@jest/globals'
import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import { promises as fs } from 'fs'
import type { DownloadableMessage } from '../../Types'
import {
	downloadContentFromMessage,
	downloadEncryptedContent,
	encryptedStream,
	getHttpStream,
	getMediaKeys,
	type MediaDownloadOptions
} from '../../Utils/messages-media'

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

describe('media download MAC trailer', () => {
	let originalFetch: typeof globalThis.fetch
	let tempFiles: string[]

	beforeEach(() => {
		originalFetch = globalThis.fetch
		tempFiles = []
	})

	afterEach(async () => {
		globalThis.fetch = originalFetch
		for (const file of tempFiles) {
			try {
				await fs.unlink(file)
			} catch {}
		}
	})

	const createEncryptedMedia = async (plaintext: Buffer) => {
		const encrypted = await encryptedStream(plaintext, 'image')
		tempFiles.push(encrypted.encFilePath)
		const ciphertextWithMac = await fs.readFile(encrypted.encFilePath)
		return { ...encrypted, ciphertextWithMac }
	}

	const mockFetchBytes = (bytes: Buffer) => {
		globalThis.fetch = async () => new Response(new Uint8Array(bytes))
	}

	const readStream = async (stream: AsyncIterable<Buffer | Uint8Array>) => {
		const chunks: Buffer[] = []
		for await (const chunk of stream) {
			chunks.push(Buffer.from(chunk))
		}
		return Buffer.concat(chunks)
	}

	it('accepts a valid MAC trailer and returns the original plaintext', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		mockFetchBytes(ciphertextWithMac)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image')
		const result = await readStream(stream)

		expect(result.equals(plaintext)).toBe(true)
	})

	it('rejects tampered ciphertext with a MAC mismatch', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		const tampered = Buffer.from(ciphertextWithMac)
		tampered[0] = tampered[0]! ^ 0xff
		mockFetchBytes(tampered)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image')
		await expect(readStream(stream)).rejects.toThrow('Media MAC mismatch')
	})

	it('rejects a tampered MAC trailer with a MAC mismatch', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		const tampered = Buffer.from(ciphertextWithMac)
		tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff
		mockFetchBytes(tampered)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image')
		await expect(readStream(stream)).rejects.toThrow('Media MAC mismatch')
	})

	it('rejects a file truncated by 4 bytes', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		mockFetchBytes(ciphertextWithMac.subarray(0, ciphertextWithMac.length - 4))

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image')
		await expect(readStream(stream)).rejects.toThrow('Media file is truncated or malformed')
	})

	it('rejects a very short file as truncated or malformed', async () => {
		const plaintext = randomBytes(64)
		const { mediaKey } = await createEncryptedMedia(plaintext)
		mockFetchBytes(Buffer.from([1, 2, 3, 4]))

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image')
		await expect(readStream(stream)).rejects.toThrow('Media file is truncated or malformed')
	})

	it('skips the MAC check for range downloads', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		mockFetchBytes(ciphertextWithMac)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image', { endByte: 40 })
		const result = await readStream(stream)

		expect(result.equals(plaintext.subarray(0, 40))).toBe(true)
	})

	it('skips the MAC check for a direct caller without macKey', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		const { cipherKey, iv } = await getMediaKeys(mediaKey, 'image')
		mockFetchBytes(ciphertextWithMac)

		const stream = await downloadEncryptedContent('https://mmg.whatsapp.net/v/test', { cipherKey, iv })
		const result = await readStream(stream)

		expect(result.equals(plaintext)).toBe(true)
	})
})

describe('media download headers', () => {
	let originalFetch: typeof globalThis.fetch
	let tempFiles: string[]

	beforeEach(() => {
		originalFetch = globalThis.fetch
		tempFiles = []
	})

	afterEach(async () => {
		globalThis.fetch = originalFetch
		for (const file of tempFiles) {
			try {
				await fs.unlink(file)
			} catch {}
		}
	})

	const createEncryptedMedia = async (plaintext: Buffer) => {
		const encrypted = await encryptedStream(plaintext, 'image')
		tempFiles.push(encrypted.encFilePath)
		const ciphertextWithMac = await fs.readFile(encrypted.encFilePath)
		return { ...encrypted, ciphertextWithMac }
	}

	const captureHeaders = (bytes: Buffer) => {
		let captured: Headers | undefined
		globalThis.fetch = (async (_input, init) => {
			captured = new Headers(init?.headers)
			return new Response(new Uint8Array(bytes))
		}) as typeof fetch
		return () => captured
	}

	const readStream = async (stream: AsyncIterable<Buffer | Uint8Array>) => {
		const chunks: Buffer[] = []
		for await (const chunk of stream) {
			chunks.push(Buffer.from(chunk))
		}
		return Buffer.concat(chunks)
	}

	it('preserves Headers instances including custom headers', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		const headers = captureHeaders(ciphertextWithMac)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image', {
			endByte: 40,
			options: { headers: new Headers({ 'X-Custom-Header': 'custom-value' }) }
		})
		const result = await readStream(stream)

		expect(result.equals(plaintext.subarray(0, 40))).toBe(true)
		expect(headers()?.get('x-custom-header')).toBe('custom-value')
		expect(headers()?.get('origin')).toBe('https://web.whatsapp.com')
		expect(headers()?.get('range')).toBe('bytes=0-48')
	})

	it('replaces lowercase origin and range headers instead of duplicating them', async () => {
		const plaintext = randomBytes(256)
		const { mediaKey, ciphertextWithMac } = await createEncryptedMedia(plaintext)
		const headers = captureHeaders(ciphertextWithMac)

		const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image', {
			endByte: 40,
			options: {
				headers: {
					origin: 'https://other.example',
					range: 'bytes=0-10',
					'X-Trace': 'trace-1'
				}
			}
		})
		const result = await readStream(stream)

		expect(result.equals(plaintext.subarray(0, 40))).toBe(true)
		expect(headers()?.get('origin')).toBe('https://web.whatsapp.com')
		expect(headers()?.get('range')).toBe('bytes=0-48')
		expect(headers()?.get('x-trace')).toBe('trace-1')
	})
})

describe('downloadContentFromMessage ranges', () => {
	const plain = randomBytes(100)

	/** serves the requested range in pieces of `pieceSize` bytes */
	const downloadRange = async (range: MediaDownloadOptions, pieceSize: number) => {
		const { mediaKey, encFilePath } = await encryptedStream(plain, 'image')
		const file = await fs.readFile(encFilePath)
		await fs.unlink(encFilePath)
		const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
			const [, from, to] = new Headers(init?.headers).get('range')?.match(/bytes=(\d+)-(\d*)/) ?? []
			const body = file.subarray(Number(from ?? 0), to ? Number(to) + 1 : undefined)
			return new Response(
				new ReadableStream({
					start(controller) {
						for (let i = 0; i < body.length; i += pieceSize) {
							controller.enqueue(new Uint8Array(body.subarray(i, i + pieceSize)))
						}

						controller.close()
					}
				})
			)
		})
		try {
			const chunks: Buffer[] = []
			for await (const chunk of await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image', range)) {
				chunks.push(chunk)
			}

			return Buffer.concat(chunks)
		} finally {
			fetchSpy.mockRestore()
		}
	}

	it.each([
		[{ startByte: 5 }, 1000],
		[{ startByte: 40 }, 1000],
		[{ startByte: 40 }, 7],
		[{ startByte: 40, endByte: 70 }, 1000],
		[{ startByte: 40, endByte: 70 }, 7],
		[{ endByte: 30 }, 7]
	])('returns exactly the bytes of %j in pieces of %i', async (range, pieceSize) => {
		const { startByte, endByte } = range as MediaDownloadOptions
		await expect(downloadRange(range, pieceSize)).resolves.toEqual(plain.subarray(startByte, endByte))
	})
})
