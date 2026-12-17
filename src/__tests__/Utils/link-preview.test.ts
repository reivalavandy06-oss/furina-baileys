import { jest } from '@jest/globals'
import { EventEmitter } from 'events'
import { Readable } from 'stream'
import { brotliCompressSync, deflateSync, gzipSync } from 'zlib'
import * as dns from 'dns'
import * as http from 'http'
import * as https from 'https'
import type { LookupAddress } from 'dns'

type LookupCb = (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void

let lookupImpl: (hostname: string, options: dns.LookupAllOptions) => Promise<LookupAddress[]> = async () => [
	{ address: '8.8.8.8', family: 4 }
]

const mockLookup = jest.fn((hostname: string, options: dns.LookupAllOptions, callback: LookupCb) => {
	void lookupImpl(hostname, options).then(
		addresses => callback(null, addresses),
		(err: NodeJS.ErrnoException) => callback(err, [])
	)
})

jest.unstable_mockModule('dns', () => ({
	...dns,
	default: {
		...dns,
		lookup: mockLookup
	},
	lookup: mockLookup
}))

type MockResponseSpec = {
	statusCode: number
	headers?: Record<string, string | string[]>
	body?: Buffer | string
}

type MockRequestSpec = {
	error?: Error
	response?: MockResponseSpec
}

let requestImpl: (url: URL, options: http.RequestOptions) => MockRequestSpec = () => ({
	response: { statusCode: 200, headers: { 'content-type': 'text/html' }, body: '<html></html>' }
})

type RequestRecord = {
	protocol: string
	url: URL
	options: http.RequestOptions
}

const requestRecords: RequestRecord[] = []

class FakeClientRequest extends EventEmitter {
	method?: string
	options?: http.RequestOptions
	protocol: string
	url: URL
	destroyed = false

	constructor(protocol: string, url: URL, options: http.RequestOptions) {
		super()
		this.protocol = protocol
		this.url = url
		this.options = options
	}

	end() {
		const spec = requestImpl(this.url, this.options ?? {})
		queueMicrotask(() => {
			if (spec.error) {
				this.emit('error', spec.error)
				return
			}
			if (!spec.response) {
				return
			}
			const res = new FakeIncomingMessage(spec.response)
			this.emit('response', res)
		})
	}

	destroy() {
		this.destroyed = true
		return this
	}
}

class FakeIncomingMessage extends Readable {
	statusCode: number
	headers: Record<string, string | string[]>
	private body?: Buffer
	resumed = false
	destroyCalled = false

	constructor(spec: MockResponseSpec) {
		super()
		this.statusCode = spec.statusCode
		this.headers = spec.headers ?? {}
		this.body = spec.body === undefined ? undefined : Buffer.isBuffer(spec.body) ? spec.body : Buffer.from(spec.body)
	}

	_read(_size: number) {
		if (this.body) {
			if (this.body.length > 0) {
				this.push(this.body)
			}
			this.body = undefined
		}
		this.push(null)
	}

	resume() {
		this.resumed = true
		return super.resume()
	}

	destroy() {
		this.destroyCalled = true
		return super.destroy()
	}
}

const fakeRequest = jest.fn((protocol: string) => {
	return (
		url: URL | string,
		options: http.RequestOptions | ((res: http.IncomingMessage) => void),
		callback?: (res: http.IncomingMessage) => void
	) => {
		const parsed = typeof url === 'string' ? new URL(url) : url
		const opts: http.RequestOptions = typeof options === 'function' ? {} : options
		const cb = typeof options === 'function' ? options : callback
		requestRecords.push({ protocol, url: parsed, options: opts })
		const req = new FakeClientRequest(protocol, parsed, opts)
		if (cb) {
			req.on('response', res => cb(res as unknown as http.IncomingMessage))
		}
		return req as unknown as http.ClientRequest
	}
})

jest.unstable_mockModule('http', () => ({
	...http,
	default: {
		...http,
		request: fakeRequest('http')
	},
	request: fakeRequest('http')
}))

jest.unstable_mockModule('https', () => ({
	...https,
	default: {
		...https,
		request: fakeRequest('https')
	},
	request: fakeRequest('https')
}))

const { createPublicOnlyLookup, getUrlInfo, isPublicAddress, publicOnlyLookup, resolvePublicAddresses } =
	await import('../../Utils/link-preview')

const silentLogger = {
	level: 'silent',
	child: () => silentLogger,
	trace: () => {},
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {}
}

const htmlPage = (title: string, image = 'https://example.com/og.png') =>
	`<html><head><title>${title}</title><meta property="og:title" content="${title}">` +
	`<meta property="og:description" content="A description"><meta property="og:image" content="${image}">` +
	`</head><body></body></html>`

const defaultFetchOpts = (headers?: Record<string, string>) => ({
	thumbnailWidth: 192,
	fetchOpts: { timeout: 1000, headers },
	logger: silentLogger
})

describe('isPublicAddress', () => {
	it.each([
		'127.0.0.1',
		'10.0.0.1',
		'172.16.0.1',
		'192.168.1.1',
		'169.254.169.254',
		'0.0.0.0',
		'::1',
		'fc00::1',
		'fe80::1',
		'::ffff:127.0.0.1',
		'::ffff:10.0.0.1',
		'100.64.0.1',
		'192.0.2.1',
		'198.51.100.1',
		'203.0.113.1',
		'224.0.0.1',
		'ff02::1',
		'2001:db8::1'
	])('rejects non-public %s', address => {
		expect(isPublicAddress(address)).toBe(false)
	})

	it.each(['8.8.8.8', '1.1.1.1', '2606:4700::1111'])('accepts public %s', address => {
		expect(isPublicAddress(address)).toBe(true)
	})
})

describe('resolvePublicAddresses', () => {
	it('rejects a private resolved address with Boom 403', async () => {
		await expect(
			resolvePublicAddresses('priv.example', async () => [{ address: '10.0.0.1', family: 4 }])
		).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('rejects a mixed public and private address list', async () => {
		await expect(
			resolvePublicAddresses('mixed.example', async () => [
				{ address: '8.8.8.8', family: 4 },
				{ address: '192.168.1.1', family: 4 }
			])
		).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('rejects an empty address list', async () => {
		await expect(resolvePublicAddresses('empty.example', async () => [])).rejects.toMatchObject({
			output: { statusCode: 403 }
		})
	})
})

describe('publicOnlyLookup', () => {
	it('validates again at connect time and rejects a rebinding to private', async () => {
		let calls = 0
		const lookup = createPublicOnlyLookup(async () => {
			calls++
			return calls === 1 ? [{ address: '8.8.8.8', family: 4 }] : [{ address: '127.0.0.1', family: 4 }]
		})

		const first = await new Promise<LookupAddress[]>((resolve, reject) => {
			lookup('rebind.example', { all: true, verbatim: true }, (err, addresses) => {
				if (err) reject(err)
				else resolve(addresses as LookupAddress[])
			})
		})
		expect(first).toEqual([{ address: '8.8.8.8', family: 4 }])

		const second = await new Promise<Error | undefined>(resolve => {
			lookup('rebind.example', { all: true, verbatim: true }, err => resolve(err ?? undefined))
		})
		expect(second).toBeInstanceOf(Error)
		expect(calls).toBe(2)
	})

	it('returns a single address when all is not requested', async () => {
		const lookup = createPublicOnlyLookup(async () => [{ address: '8.8.8.8', family: 4 }])
		const result = await new Promise<{ address: unknown; family?: number }>((resolve, reject) => {
			lookup('single.example', {}, (err, address, family) => {
				if (err) reject(err)
				else resolve({ address, family })
			})
		})
		expect(result).toEqual({ address: '8.8.8.8', family: 4 })
	})
})

describe('getUrlInfo safe page fetcher', () => {
	beforeEach(() => {
		requestRecords.length = 0
		mockLookup.mockClear()
		lookupImpl = async () => [{ address: '8.8.8.8', family: 4 }]
		requestImpl = () => ({
			response: { statusCode: 200, headers: { 'content-type': 'text/html' }, body: htmlPage('Preview') }
		})
	})

	it('rejects non-http(s) URLs', async () => {
		requestImpl = () => {
			throw new Error('request should not be called')
		}
		await expect(getUrlInfo('ftp://example.com/file', defaultFetchOpts())).resolves.toBeUndefined()
		expect(requestRecords).toHaveLength(0)
	})

	it('rejects a domain resolving to a private address before fetching', async () => {
		lookupImpl = async () => [{ address: '10.0.0.1', family: 4 }]
		requestImpl = () => {
			throw new Error('request should not be called')
		}
		await expect(getUrlInfo('https://private.example/page', defaultFetchOpts())).resolves.toBeUndefined()
		expect(requestRecords).toHaveLength(0)
	})

	it('rejects a domain resolving to mixed public and private addresses', async () => {
		lookupImpl = async () => [
			{ address: '8.8.8.8', family: 4 },
			{ address: '127.0.0.1', family: 4 }
		]
		requestImpl = () => {
			throw new Error('request should not be called')
		}
		await expect(getUrlInfo('https://mixed.example/page', defaultFetchOpts())).resolves.toBeUndefined()
		expect(requestRecords).toHaveLength(0)
	})

	it('rejects a redirect to a private host', async () => {
		let hop = 0
		requestImpl = () => {
			hop++
			return { response: { statusCode: 302, headers: { location: 'http://127.0.0.1/admin' } } }
		}
		lookupImpl = async hostname =>
			hostname === '127.0.0.1' ? [{ address: '127.0.0.1', family: 4 }] : [{ address: '8.8.8.8', family: 4 }]

		await expect(getUrlInfo('https://public.example/page', defaultFetchOpts())).resolves.toBeUndefined()
		expect(hop).toBe(1)
		expect(requestRecords).toHaveLength(1)
	})

	it('drops credential headers on cross-origin redirects', async () => {
		let hop = 0
		requestImpl = (): MockRequestSpec => {
			hop++
			if (hop === 1) {
				return {
					response: {
						statusCode: 302,
						headers: { location: 'https://other.example/landing' }
					}
				}
			}
			return {
				response: { statusCode: 200, headers: { 'content-type': 'text/html' }, body: htmlPage('Cross') }
			}
		}

		const result = await getUrlInfo(
			'https://public.example/page',
			defaultFetchOpts({
				'Authorization': 'Bearer secret-token',
				'Cookie': 'session=secret',
				'X-Api-Key': 'secret-key',
				'Proxy-Authorization': 'Basic secret',
				'Accept-Language': 'en-US',
				'User-Agent': 'test-agent'
			})
		)

		expect(result?.title).toBe('Cross')
		expect(requestRecords).toHaveLength(2)
		const firstHeaders = requestRecords[0]!.options.headers as Record<string, string>
		const secondHeaders = requestRecords[1]!.options.headers as Record<string, string>
		expect(firstHeaders.authorization).toBe('Bearer secret-token')
		expect(firstHeaders.cookie).toBe('session=secret')
		expect(secondHeaders.authorization).toBeUndefined()
		expect(secondHeaders.cookie).toBeUndefined()
		expect(secondHeaders['x-api-key']).toBeUndefined()
		expect(secondHeaders['proxy-authorization']).toBeUndefined()
		expect(secondHeaders['accept-language']).toBe('en-US')
		expect(secondHeaders['user-agent']).toBe('test-agent')
	})

	it('allows at most 5 redirect hops', async () => {
		requestImpl = () => ({
			response: {
				statusCode: 302,
				headers: { location: `https://public.example/hop-${requestRecords.length + 1}` }
			}
		})

		await expect(getUrlInfo('https://public.example/start', defaultFetchOpts())).resolves.toBeUndefined()
		expect(requestRecords).toHaveLength(6)
	})

	it('does not decode a non-2xx body', async () => {
		requestImpl = () => ({
			response: {
				statusCode: 500,
				headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' },
				body: gzipSync(Buffer.from(htmlPage('Error')))
			}
		})

		await expect(getUrlInfo('https://public.example/page', defaultFetchOpts())).resolves.toBeUndefined()
		expect(requestRecords).toHaveLength(1)
	})

	it.each([
		['gzip', (body: Buffer) => gzipSync(body)],
		['deflate', (body: Buffer) => deflateSync(body)],
		['br', (body: Buffer) => brotliCompressSync(body)],
		['gzip, deflate, br', (body: Buffer) => brotliCompressSync(deflateSync(gzipSync(body)))]
	])('decodes stacked %s content encodings from last to first', async (encoding, encode) => {
		const body = Buffer.from(htmlPage('Stacked'))
		requestImpl = () => ({
			response: {
				statusCode: 200,
				headers: { 'content-type': 'text/html', 'content-encoding': encoding },
				body: encode(body)
			}
		})

		const result = await getUrlInfo('https://public.example/page', defaultFetchOpts())
		expect(result?.title).toBe('Stacked')
	})

	it('does not fetch an og:image thumbnail in step 1', async () => {
		requestImpl = () => ({
			response: {
				statusCode: 200,
				headers: { 'content-type': 'text/html' },
				body: htmlPage('NoImageFetch', 'https://cdn.example/og.png')
			}
		})

		const result = await getUrlInfo('https://public.example/page', defaultFetchOpts())
		expect(result?.title).toBe('NoImageFetch')
		expect(result?.originalThumbnailUrl).toBe('https://cdn.example/og.png')
		expect(result?.jpegThumbnail).toBeUndefined()
		expect(result?.highQualityThumbnail).toBeUndefined()
		expect(requestRecords).toHaveLength(1)
		expect(requestRecords[0]!.url.hostname).toBe('public.example')
	})

	it('returns undefined instead of throwing on validation errors', async () => {
		lookupImpl = async () => [{ address: '127.0.0.1', family: 4 }]
		await expect(getUrlInfo('http://localhost/admin', defaultFetchOpts())).resolves.toBeUndefined()
		await expect(getUrlInfo('not a url', defaultFetchOpts())).resolves.toBeUndefined()
		await expect(getUrlInfo('', defaultFetchOpts())).resolves.toBeUndefined()
	})

	it('passes the public-only lookup to the HTTP request', async () => {
		const result = await getUrlInfo('https://public.example/page', defaultFetchOpts())
		expect(result?.title).toBe('Preview')
		expect(requestRecords[0]!.options.lookup).toBe(publicOnlyLookup)
		expect(requestRecords[0]!.options.agent).toBe(false)
	})

	it('returns undefined when the page request fails', async () => {
		requestImpl = () => ({ error: new Error('connection refused') })
		await expect(getUrlInfo('https://public.example/page', defaultFetchOpts())).resolves.toBeUndefined()
	})
})
