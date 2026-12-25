import { jest } from '@jest/globals'
import * as fs from 'fs'
import * as http from 'http'
import { Agent } from 'https'
import * as os from 'os'
import * as path from 'path'
import { Readable } from 'stream'
import type { MediaConnInfo, SocketConfig } from '../../Types'
import type { ILogger } from '../../Utils/logger'
import {
	encryptedStream,
	extractImageThumb,
	extractVideoThumb,
	generateProfilePicture,
	getAudioWaveform,
	getWAUploadToServer,
	type UploadParams,
	uploadWithNodeHttp
} from '../../Utils/messages-media'

const createTempFile = async (content: string): Promise<string> => {
	const filePath = path.join(os.tmpdir(), `test-upload-${Date.now()}.txt`)
	await fs.promises.writeFile(filePath, content)
	return filePath
}

const cleanupTempFile = async (filePath: string): Promise<void> => {
	try {
		await fs.promises.unlink(filePath)
	} catch {}
}

const createLogger = (): ILogger => {
	const logger: ILogger = {
		level: 'silent',
		child: () => logger,
		trace: () => {},
		debug: () => {},
		info: () => {},
		warn: () => {},
		error: () => {}
	}
	return logger
}

describe('uploadWithNodeHttp', () => {
	let server: http.Server
	let serverPort: number
	let tempFilePath: string
	const testFileContent = 'Hello, this is test content for upload!'

	beforeAll(async () => {
		tempFilePath = await createTempFile(testFileContent)
	})

	afterAll(async () => {
		await cleanupTempFile(tempFilePath)
	})

	afterEach(() => {
		if (server) {
			server.close()
		}
	})

	const startServer = (handler: http.RequestListener): Promise<number> => {
		return new Promise(resolve => {
			server = http.createServer(handler)
			server.listen(0, () => {
				const address = server.address()
				if (address && typeof address === 'object') {
					serverPort = address.port
					resolve(serverPort)
				}
			})
		})
	}

	it('should successfully upload a file and receive JSON response', async () => {
		const expectedResponse = { url: 'https://example.com/media/123', direct_path: '/media/123' }
		let receivedBody = ''

		await startServer((req, res) => {
			req.on('data', chunk => {
				receivedBody += chunk
			})
			req.on('end', () => {
				res.writeHead(200, { 'Content-Type': 'application/json' })
				res.end(JSON.stringify(expectedResponse))
			})
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(receivedBody).toBe(testFileContent)
	})

	it('should follow a single redirect (302)', async () => {
		const expectedResponse = { url: 'https://example.com/media/456', direct_path: '/media/456' }
		let requestCount = 0

		await startServer((req, res) => {
			requestCount++
			if (req.url === '/upload') {
				res.writeHead(302, { Location: `http://localhost:${serverPort}/final` })
				res.end()
			} else if (req.url === '/final') {
				let body = ''
				req.on('data', chunk => (body += chunk))
				req.on('end', () => {
					res.writeHead(200, { 'Content-Type': 'application/json' })
					res.end(JSON.stringify(expectedResponse))
				})
			}
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(requestCount).toBe(2)
	})

	it('should follow multiple redirects (301 -> 302 -> 200)', async () => {
		const expectedResponse = { url: 'https://example.com/media/789', direct_path: '/media/789' }
		let requestCount = 0

		await startServer((req, res) => {
			requestCount++
			if (req.url === '/upload') {
				res.writeHead(301, { Location: `http://localhost:${serverPort}/redirect1` })
				res.end()
			} else if (req.url === '/redirect1') {
				res.writeHead(302, { Location: `http://localhost:${serverPort}/redirect2` })
				res.end()
			} else if (req.url === '/redirect2') {
				res.writeHead(307, { Location: `http://localhost:${serverPort}/final` })
				res.end()
			} else if (req.url === '/final') {
				let body = ''
				req.on('data', chunk => (body += chunk))
				req.on('end', () => {
					res.writeHead(200, { 'Content-Type': 'application/json' })
					res.end(JSON.stringify(expectedResponse))
				})
			}
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(requestCount).toBe(4)
	})

	it('should throw error on too many redirects (more than 5)', async () => {
		await startServer((req, res) => {
			const currentNum = parseInt(req.url?.replace('/redirect', '') || '0')
			res.writeHead(302, { Location: `http://localhost:${serverPort}/redirect${currentNum + 1}` })
			res.end()
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/redirect0`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		await expect(uploadWithNodeHttp(params)).rejects.toThrow('Too many redirects')
	})

	it('should return undefined for non-JSON response', async () => {
		await startServer((req, res) => {
			let body = ''
			req.on('data', chunk => (body += chunk))
			req.on('end', () => {
				res.writeHead(200, { 'Content-Type': 'text/html' })
				res.end('<html>Not JSON</html>')
			})
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toBeUndefined()
	})

	it('should handle relative redirect URLs', async () => {
		const expectedResponse = { url: 'https://example.com/media/rel', direct_path: '/media/rel' }
		let requestCount = 0

		await startServer((req, res) => {
			requestCount++
			if (req.url === '/upload') {
				res.writeHead(302, { Location: '/final' })
				res.end()
			} else if (req.url === '/final') {
				let body = ''
				req.on('data', chunk => (body += chunk))
				req.on('end', () => {
					res.writeHead(200, { 'Content-Type': 'application/json' })
					res.end(JSON.stringify(expectedResponse))
				})
			}
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(requestCount).toBe(2)
	})

	it('should preserve headers on redirect', async () => {
		const expectedResponse = { success: true }
		let capturedHeaders: http.IncomingHttpHeaders | undefined

		await startServer((req, res) => {
			if (req.url === '/upload') {
				res.writeHead(302, { Location: `http://localhost:${serverPort}/final` })
				res.end()
			} else if (req.url === '/final') {
				capturedHeaders = req.headers
				let body = ''
				req.on('data', chunk => (body += chunk))
				req.on('end', () => {
					res.writeHead(200, { 'Content-Type': 'application/json' })
					res.end(JSON.stringify(expectedResponse))
				})
			}
		})

		const customHeaders = {
			'Content-Type': 'application/octet-stream',
			'X-Custom-Header': 'test-value',
			Authorization: 'Bearer token123'
		}

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: customHeaders
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(capturedHeaders?.['x-custom-header']).toBe('test-value')
		expect(capturedHeaders?.['authorization']).toBe('Bearer token123')
	})

	it('keeps credentials away from another origin a redirect leads to', async () => {
		let received: http.IncomingHttpHeaders | undefined
		const other = http.createServer((req, res) => {
			received = req.headers
			req.resume().on('end', () => res.end(JSON.stringify({ success: true })))
		})
		await new Promise<void>(resolve => other.listen(0, resolve))
		try {
			const { port } = other.address() as { port: number }
			await startServer((req, res) => {
				req.resume()
				res.writeHead(307, { Location: `http://localhost:${port}/final` })
				res.end()
			})

			await uploadWithNodeHttp({
				url: `http://localhost:${serverPort}/upload`,
				filePath: tempFilePath,
				headers: { 'X-Trace': 'trace-1', Authorization: 'secret', cookie: 'a=b', 'Proxy-Authorization': 'secret' }
			})

			expect(received?.['x-trace']).toBe('trace-1')
			for (const name of ['authorization', 'cookie', 'proxy-authorization']) {
				expect(received).not.toHaveProperty(name)
			}
		} finally {
			await new Promise(resolve => other.close(resolve))
		}
	})

	it('should re-stream file content on redirect', async () => {
		const expectedResponse = { success: true }
		let finalReceivedBody = ''

		await startServer((req, res) => {
			if (req.url === '/upload') {
				req.on('data', () => {})
				req.on('end', () => {
					res.writeHead(302, { Location: `http://localhost:${serverPort}/final` })
					res.end()
				})
			} else if (req.url === '/final') {
				req.on('data', chunk => {
					finalReceivedBody += chunk
				})
				req.on('end', () => {
					res.writeHead(200, { 'Content-Type': 'application/json' })
					res.end(JSON.stringify(expectedResponse))
				})
			}
		})

		const params: UploadParams = {
			url: `http://localhost:${serverPort}/upload`,
			filePath: tempFilePath,
			headers: { 'Content-Type': 'application/octet-stream' }
		}

		const result = await uploadWithNodeHttp(params)

		expect(result).toEqual(expectedResponse)
		expect(finalReceivedBody).toBe(testFileContent)
	})
})

describe('getWAUploadToServer', () => {
	let tempFilePath: string
	let originalFetch: typeof globalThis.fetch
	let originalBunDescriptor: PropertyDescriptor | undefined

	beforeAll(async () => {
		tempFilePath = await createTempFile('fetch upload content')
	})

	beforeEach(() => {
		originalFetch = globalThis.fetch
		originalBunDescriptor = Object.getOwnPropertyDescriptor(process.versions, 'bun')
		Object.defineProperty(process.versions, 'bun', {
			value: 'test-runtime',
			configurable: true
		})
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
		if (originalBunDescriptor) {
			Object.defineProperty(process.versions, 'bun', originalBunDescriptor)
		} else {
			delete (process.versions as { bun?: string }).bun
		}
	})

	afterAll(async () => {
		await cleanupTempFile(tempFilePath)
	})

	it('does not pass a generic https Agent as a fetch dispatcher', async () => {
		let fetchInit: RequestInit | undefined
		globalThis.fetch = (async (_input, init) => {
			fetchInit = init
			return new Response(JSON.stringify({ url: 'https://example.com/media', direct_path: '/media' }), {
				headers: { 'Content-Type': 'application/json' }
			})
		}) as typeof fetch

		const mediaConn: MediaConnInfo = {
			auth: 'auth-token',
			ttl: 60,
			hosts: [{ hostname: 'upload.example.com', maxContentLengthBytes: 1024 }],
			fetchDate: new Date()
		}
		const upload = getWAUploadToServer(
			{
				customUploadHosts: [],
				fetchAgent: new Agent(),
				logger: createLogger(),
				options: {}
			} as Partial<SocketConfig> as SocketConfig,
			async () => mediaConn
		)

		await expect(upload(tempFilePath, { fileEncSha256B64: 'abc123', mediaType: 'image' })).resolves.toEqual({
			mediaUrl: 'https://example.com/media',
			directPath: '/media',
			meta_hmac: undefined,
			fbid: undefined,
			ts: undefined
		})
		expect((fetchInit as (RequestInit & { dispatcher?: unknown }) | undefined)?.dispatcher).toBeUndefined()
	})

	it('preserves Headers instances in config.options.headers', async () => {
		let capturedHeaders: Record<string, string> | undefined
		globalThis.fetch = (async (_input, init) => {
			capturedHeaders = init?.headers as Record<string, string>
			return new Response(JSON.stringify({ url: 'https://example.com/media', direct_path: '/media' }), {
				headers: { 'Content-Type': 'application/json' }
			})
		}) as typeof fetch

		const mediaConn: MediaConnInfo = {
			auth: 'auth-token',
			ttl: 60,
			hosts: [{ hostname: 'upload.example.com', maxContentLengthBytes: 1024 }],
			fetchDate: new Date()
		}
		const upload = getWAUploadToServer(
			{
				customUploadHosts: [],
				logger: createLogger(),
				options: {
					headers: new Headers({
						'X-Custom-Header': 'upload-val',
						origin: 'https://other.example',
						'content-type': 'text/plain'
					})
				}
			} as Partial<SocketConfig> as SocketConfig,
			async () => mediaConn
		)

		await upload(tempFilePath, { fileEncSha256B64: 'abc123', mediaType: 'image' })

		expect(capturedHeaders).toBeDefined()
		const normalized = new Headers(capturedHeaders)
		expect(normalized.get('x-custom-header')).toBe('upload-val')
		expect(normalized.get('origin')).toBe('https://web.whatsapp.com')
		expect(normalized.get('content-type')).toBe('application/octet-stream')
	})

	it('overrides lowercase origin and content-type headers without leaving duplicate keys', async () => {
		let capturedHeaders: Record<string, string> | undefined
		globalThis.fetch = (async (_input, init) => {
			capturedHeaders = init?.headers as Record<string, string>
			return new Response(JSON.stringify({ url: 'https://example.com/media', direct_path: '/media' }), {
				headers: { 'Content-Type': 'application/json' }
			})
		}) as typeof fetch

		const mediaConn: MediaConnInfo = {
			auth: 'auth-token',
			ttl: 60,
			hosts: [{ hostname: 'upload.example.com', maxContentLengthBytes: 1024 }],
			fetchDate: new Date()
		}
		const upload = getWAUploadToServer(
			{
				customUploadHosts: [],
				logger: createLogger(),
				options: {
					headers: {
						origin: 'https://other.example',
						'content-type': 'text/plain',
						'X-Trace': 'trace-1'
					}
				}
			} as Partial<SocketConfig> as SocketConfig,
			async () => mediaConn
		)

		await upload(tempFilePath, { fileEncSha256B64: 'abc123', mediaType: 'image' })

		expect(capturedHeaders).toBeDefined()
		const keys = Object.keys(capturedHeaders!).map(k => k.toLowerCase())
		expect(keys.filter(k => k === 'origin')).toHaveLength(1)
		expect(keys.filter(k => k === 'content-type')).toHaveLength(1)
		const normalized = new Headers(capturedHeaders)
		expect(normalized.get('origin')).toBe('https://web.whatsapp.com')
		expect(normalized.get('content-type')).toBe('application/octet-stream')
		expect(normalized.get('x-trace')).toBe('trace-1')
	})
})

describe('encryptedStream', () => {
	const cleanupFiles = async (files: (string | undefined)[]) => {
		for (const file of files) {
			if (file) {
				try {
					await fs.promises.unlink(file)
				} catch {}
			}
		}
	}

	it('should encrypt a buffer and return valid result without hanging', async () => {
		const testData = Buffer.from('Hello, this is test content for encryption!')

		const result = await encryptedStream(testData, 'image')

		expect(result).toBeDefined()
		expect(result.mediaKey).toBeDefined()
		expect(result.mediaKey.length).toBe(32)
		expect(result.encFilePath).toBeDefined()
		expect(result.fileSha256).toBeDefined()
		expect(result.fileEncSha256).toBeDefined()
		expect(result.mac).toBeDefined()
		expect(result.mac.length).toBe(10)
		expect(result.fileLength).toBe(testData.length)

		const encFileExists = await fs.promises
			.access(result.encFilePath)
			.then(() => true)
			.catch(() => false)
		expect(encFileExists).toBe(true)

		await cleanupFiles([result.encFilePath, result.originalFilePath])
	})

	it('should encrypt a stream and complete without race condition', async () => {
		const chunks = ['chunk1', 'chunk2', 'chunk3', 'chunk4', 'chunk5']
		const testStream = Readable.from(chunks.map(c => Buffer.from(c)))

		const result = await encryptedStream({ stream: testStream }, 'document')

		expect(result).toBeDefined()
		expect(result.mediaKey).toBeDefined()
		expect(result.encFilePath).toBeDefined()
		expect(result.fileLength).toBe(chunks.join('').length)

		await cleanupFiles([result.encFilePath, result.originalFilePath])
	})

	it('should save original file when saveOriginalFileIfRequired is true', async () => {
		const testData = Buffer.from('Original file content to save')

		const result = await encryptedStream(testData, 'audio', {
			saveOriginalFileIfRequired: true
		})

		expect(result).toBeDefined()
		expect(result.originalFilePath).toBeDefined()

		const originalContent = await fs.promises.readFile(result.originalFilePath!)
		expect(originalContent.toString()).toBe(testData.toString())

		await cleanupFiles([result.encFilePath, result.originalFilePath])
	})

	it('should complete encryption for various media types', async () => {
		const mediaTypes = ['image', 'video', 'audio', 'document', 'sticker'] as const
		const testData = Buffer.from('Test data for different media types')

		for (const mediaType of mediaTypes) {
			const result = await encryptedStream(testData, mediaType)

			expect(result).toBeDefined()
			expect(result.mediaKey).toBeDefined()
			expect(result.encFilePath).toBeDefined()

			await cleanupFiles([result.encFilePath, result.originalFilePath])
		}
	})

	it('should handle empty buffer without hanging', async () => {
		const emptyData = Buffer.from('')

		const result = await encryptedStream(emptyData, 'image')

		expect(result).toBeDefined()
		expect(result.fileLength).toBe(0)
		expect(result.encFilePath).toBeDefined()

		await cleanupFiles([result.encFilePath, result.originalFilePath])
	})

	it('should handle small content that finishes quickly', async () => {
		const smallData = Buffer.from('x')

		const result = await encryptedStream(smallData, 'image')

		expect(result).toBeDefined()
		expect(result.fileLength).toBe(1)

		await cleanupFiles([result.encFilePath, result.originalFilePath])
	})

	it('should complete multiple concurrent encryptions without deadlock', async () => {
		const testData = Buffer.from('Concurrent encryption test')

		const promises = Array.from({ length: 5 }, () => encryptedStream(testData, 'image'))

		const results = await Promise.all(promises)

		expect(results.length).toBe(5)
		for (const result of results) {
			expect(result).toBeDefined()
			expect(result.mediaKey).toBeDefined()
			await cleanupFiles([result.encFilePath, result.originalFilePath])
		}
	})

	describe('remote maxContentLength', () => {
		let server: http.Server
		let baseUrl: string

		beforeAll(async () => {
			server = http.createServer((req, res) => {
				const chunkSizes = (req.url ?? '/').slice(1).split(',').map(Number)
				res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
				let timer: ReturnType<typeof setTimeout> | undefined
				res.on('close', () => {
					if (timer) {
						clearTimeout(timer)
					}
				})
				const writeNext = (i: number) => {
					if (res.destroyed || res.writableEnded) {
						return
					}

					if (i >= chunkSizes.length) {
						res.end()
						return
					}

					res.write(Buffer.alloc(chunkSizes[i]!, 1))
					timer = setTimeout(() => writeNext(i + 1), 20)
				}

				writeNext(0)
			})
			await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
			const { port } = server.address() as { port: number }
			baseUrl = `http://127.0.0.1:${port}`
		})

		afterAll(async () => {
			server.closeAllConnections()
			await new Promise<void>(resolve => server.close(() => resolve()))
		})

		it('should accept a single-chunk response whose size equals maxContentLength', async () => {
			const result = await encryptedStream({ url: `${baseUrl}/100` }, 'document', {
				opts: { maxContentLength: 100 } as any
			})

			try {
				expect(result.fileLength).toBe(100)
			} finally {
				await cleanupFiles([result.encFilePath, result.originalFilePath])
			}
		})

		it('should accept a multi-chunk response within maxContentLength', async () => {
			// total (100) <= limit (100), but total + last chunk (150) > limit
			const result = await encryptedStream({ url: `${baseUrl}/50,50` }, 'document', {
				opts: { maxContentLength: 100 } as any
			})

			try {
				expect(result.fileLength).toBe(100)
			} finally {
				await cleanupFiles([result.encFilePath, result.originalFilePath])
			}
		})

		it('should reject a response whose total size exceeds maxContentLength', async () => {
			await expect(
				encryptedStream({ url: `${baseUrl}/50,51` }, 'document', {
					opts: { maxContentLength: 100 } as any
				})
			).rejects.toThrow('content length exceeded when encrypting "remote"')
		})
	})
})

describe('extractVideoThumb input validation', () => {
	it('rejects injection in time', async () => {
		await expect(
			extractVideoThumb('in.mp4', 'out.jpg', '00:00:00; rm -rf /', { width: 32, height: 32 })
		).rejects.toThrow()
	})

	it('rejects destPath starting with -', async () => {
		await expect(extractVideoThumb('in.mp4', '-o evil.jpg', '00:00:00', { width: 32, height: 32 })).rejects.toThrow()
	})

	it('rejects empty path', async () => {
		await expect(extractVideoThumb('', 'out.jpg', '00:00:00', { width: 32, height: 32 })).rejects.toThrow()
	})

	it('rejects null byte in path', async () => {
		await expect(extractVideoThumb('in .mp4', 'out.jpg', '00:00:00', { width: 32, height: 32 })).rejects.toThrow()
	})

	it('rejects non-positive width', async () => {
		await expect(extractVideoThumb('in.mp4', 'out.jpg', '00:00:00', { width: 0, height: 32 })).rejects.toThrow()
	})
})

describe('jimp 2 image helpers', () => {
	const tinyPng = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADAQMAAACDJEzCAAAAA1BMVEX/AAAZ4gk3AAAACklEQVR4AWMAAwAABgABeV6XjwAAAABJRU5ErkJggg==',
		'base64'
	)

	it('extractImageThumb returns JPEG bytes and original dimensions', async () => {
		const result = await extractImageThumb(tinyPng, 4)

		expect(result.original).toEqual({ width: 2, height: 3 })
		expect(Buffer.isBuffer(result.buffer)).toBe(true)
		expect(result.buffer.length).toBeGreaterThan(2)
		expect(result.buffer.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]))
	})

	it('generateProfilePicture returns a JPEG buffer', async () => {
		const result = await generateProfilePicture(tinyPng, { width: 4, height: 4 })

		expect(Buffer.isBuffer(result.img)).toBe(true)
		expect(result.img.length).toBeGreaterThan(2)
		expect(result.img.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]))
	})
})

describe('getAudioWaveform audio-decode compatibility', () => {
	type DecodedAudioMock = {
		channelData?: Float32Array[]
		sampleRate?: number
		getChannelData?: (channel: number) => Float32Array
	}

	let decodedAudio: DecodedAudioMock = {}
	const decodeMock = jest.fn(async () => decodedAudio)

	jest.unstable_mockModule(
		'audio-decode',
		() => ({
			default: decodeMock
		}),
		{ virtual: true }
	)

	beforeEach(() => {
		decodeMock.mockClear()
		decodedAudio = {}
	})

	it('uses getChannelData from AudioBuffer v2', async () => {
		const channel = Float32Array.from({ length: 256 }, (_, i) => (i % 2 === 0 ? 0.5 : -0.5))
		const getChannelData = jest.fn(() => channel)
		decodedAudio = { getChannelData }

		const waveform = await getAudioWaveform(Buffer.from('audio'))

		expect(getChannelData).toHaveBeenCalledWith(0)
		expect(waveform).toBeInstanceOf(Uint8Array)
		expect(waveform?.length).toBe(64)
		expect(waveform?.every(v => v === 100)).toBe(true)
	})

	it('uses channelData from plain object v3', async () => {
		const channel = new Float32Array(256).fill(0.25)
		decodedAudio = { channelData: [channel], sampleRate: 48000 }

		const waveform = await getAudioWaveform(Buffer.from('audio'))

		expect(waveform).toBeInstanceOf(Uint8Array)
		expect(waveform?.length).toBe(64)
		expect(waveform?.every(v => v === 100)).toBe(true)
	})

	it('logs Boom 400 error and returns undefined when audio has no channel data', async () => {
		const debug = jest.fn()
		decodedAudio = { sampleRate: 48000 }

		const waveform = await getAudioWaveform(Buffer.from('audio'), { ...createLogger(), debug })

		expect(waveform).toBeUndefined()
		expect(debug).toHaveBeenCalledWith(expect.stringContaining('Decoded audio has no channel data'))
	})

	it('logs Boom 400 error and returns undefined when channelData[0] is missing', async () => {
		const debug = jest.fn()
		decodedAudio = { channelData: [], sampleRate: 48000 }

		const waveform = await getAudioWaveform(Buffer.from('audio'), { ...createLogger(), debug })

		expect(waveform).toBeUndefined()
		expect(debug).toHaveBeenCalledWith(expect.stringContaining('Decoded audio has no channel data'))
	})

	it('passes audio-decode only the audio, when the buffer is a slice of a larger one', async () => {
		decodedAudio = { channelData: [new Float32Array(128).fill(0.5)], sampleRate: 48000 }
		const pool = Buffer.concat([Buffer.from('other data'), Buffer.from('RIFF....WAVE')])

		await getAudioWaveform(pool.subarray(10))

		// audio-decode reads the whole ArrayBuffer behind the view it gets
		const [view] = decodeMock.mock.calls.at(-1) as unknown as [Uint8Array]
		expect(Buffer.from(view.buffer).toString('latin1')).toBe('RIFF....WAVE')
	})
})
