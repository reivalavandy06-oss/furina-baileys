import { Boom } from '@hapi/boom'
import * as dns from 'dns'
import * as http from 'http'
import * as https from 'https'
import { BlockList, isIP, type LookupFunction } from 'net'
import { Transform, Writable } from 'stream'
import { pipeline } from 'stream/promises'
import { createBrotliDecompress, createGunzip, createInflate } from 'zlib'
import type { WAMediaUploadFunction, WAUrlInfo } from '../Types'
import type { ILogger } from './logger'
import { prepareWAMessageMedia } from './messages'
import { extractImageThumb } from './messages-media'

const THUMBNAIL_WIDTH_PX = 192
const DEFAULT_FETCH_TIMEOUT_MS = 3000
const MAX_HTML_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

const CROSS_ORIGIN_HEADER_ALLOWLIST = new Set([
	'accept',
	'accept-language',
	'accept-encoding',
	'user-agent',
	'cache-control',
	'pragma'
])

const BLOCKED_ADDRESSES = new BlockList()
const BLOCKED_IPV4_RANGES: Array<[string, number]> = [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.0.2.0', 24],
	['192.88.99.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['198.51.100.0', 24],
	['203.0.113.0', 24],
	['224.0.0.0', 4],
	['240.0.0.0', 4]
]
const BLOCKED_IPV6_RANGES: Array<[string, number]> = [
	['::', 128],
	['::1', 128],
	['::', 96],
	['64:ff9b::', 96],
	['64:ff9b:1::', 48],
	['100::', 64],
	['2001::', 32],
	['2001:2::', 48],
	['2001:10::', 28],
	['2001:20::', 28],
	['2001:db8::', 32],
	['2002::', 16],
	['3fff::', 20],
	['fc00::', 7],
	['fe80::', 10],
	['fec0::', 10],
	['ff00::', 8]
]

for (const [network, prefix] of BLOCKED_IPV4_RANGES) {
	BLOCKED_ADDRESSES.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of BLOCKED_IPV6_RANGES) {
	BLOCKED_ADDRESSES.addSubnet(network, prefix, 'ipv6')
}

export const isPublicAddress = (address: string): boolean => {
	if (typeof address !== 'string') {
		return false
	}
	const trimmed = address.trim()
	const unbracketed = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed
	const withoutZone = unbracketed.split('%')[0] ?? ''
	const family = isIP(withoutZone)
	if (family === 0) {
		return false
	}
	return !BLOCKED_ADDRESSES.check(withoutZone, family === 4 ? 'ipv4' : 'ipv6')
}

type LookupAll = (hostname: string, options: dns.LookupAllOptions) => Promise<dns.LookupAddress[]>

const lookupAllAddresses: LookupAll = (hostname, options) =>
	new Promise((resolve, reject) => {
		dns.lookup(hostname, options, (err, addresses) => {
			if (err) {
				reject(err)
			} else {
				resolve(addresses)
			}
		})
	})

const nonPublicAddressError = () =>
	new Boom('Link preview target must resolve to a public address', { statusCode: 403 })

export const resolvePublicAddresses = async (
	hostname: string,
	lookup: LookupAll = lookupAllAddresses
): Promise<dns.LookupAddress[]> => {
	const addresses = await lookup(hostname, { all: true, verbatim: true })
	if (!Array.isArray(addresses) || addresses.length === 0) {
		throw nonPublicAddressError()
	}
	for (const address of addresses) {
		if (!address || typeof address.address !== 'string' || !isPublicAddress(address.address)) {
			throw nonPublicAddressError()
		}
	}
	return addresses
}

export const createPublicOnlyLookup = (lookup: LookupAll = lookupAllAddresses): LookupFunction => {
	return (hostname, options, callback) => {
		const wantsAll = Boolean(options?.all)
		void resolvePublicAddresses(hostname, lookup).then(
			addresses => {
				if (wantsAll) {
					callback(null, addresses)
				} else {
					const first = addresses[0]!
					callback(null, first.address, first.family)
				}
			},
			(err: unknown) => {
				const error = err instanceof Error ? err : new Error(String(err))
				if (wantsAll) {
					callback(error, [])
				} else {
					callback(error, '', 0)
				}
			}
		)
	}
}

export const publicOnlyLookup: LookupFunction = createPublicOnlyLookup()

interface HeadersObject {
	append: (name: string, value: string) => void
	delete: (name: string) => void
	get: (name: string) => string | null
	getSetCookie: () => string[]
	has: (name: string) => boolean
	set: (name: string, value: string) => void
	forEach: (callbackfn: (value: string, key: string, parent: HeadersObject) => void, thisArg?: unknown) => void
}

type RequestHeadersInit = Record<string, string> | Array<[string, string]> | HeadersObject

export type URLGenerationOptions = {
	thumbnailWidth: number
	fetchOpts: {
		/** Timeout in ms */
		timeout: number
		/**
		 * Not supported by the safe preview fetcher.
		 * A non-empty value is rejected with Boom 400.
		 */
		proxyUrl?: string
		headers?: RequestHeadersInit
	}
	uploadImage?: WAMediaUploadFunction
	logger?: ILogger
}

const normalizeHeaders = (headers?: RequestHeadersInit): Record<string, string> => {
	const normalized: Record<string, string> = {}
	if (!headers) {
		return normalized
	}
	if (Array.isArray(headers)) {
		for (const [name, value] of headers) {
			normalized[name.toLowerCase()] = value
		}
		return normalized
	}
	if (typeof (headers as HeadersObject).forEach === 'function') {
		const headerBag = headers as HeadersObject
		headerBag.forEach((value, name) => {
			normalized[name.toLowerCase()] = value
		})
		return normalized
	}
	for (const [name, value] of Object.entries(headers as Record<string, string>)) {
		normalized[name.toLowerCase()] = value
	}
	return normalized
}

const headersForHop = (targetUrl: URL, initialOrigin: string, callerHeaders: Record<string, string>) => {
	if (targetUrl.origin === initialOrigin) {
		return callerHeaders
	}
	const safeHeaders: Record<string, string> = {}
	for (const [name, value] of Object.entries(callerHeaders)) {
		if (CROSS_ORIGIN_HEADER_ALLOWLIST.has(name)) {
			safeHeaders[name] = value
		}
	}
	return safeHeaders
}

const normalizeResponseHeaders = (headers: http.IncomingHttpHeaders): Record<string, string> => {
	const normalized: Record<string, string> = {}
	for (const [name, value] of Object.entries(headers)) {
		if (typeof value === 'string') {
			normalized[name.toLowerCase()] = value
		} else if (Array.isArray(value)) {
			normalized[name.toLowerCase()] = value.join(', ')
		}
	}
	return normalized
}

const getContentEncodings = (headers: Record<string, string>) =>
	(headers['content-encoding'] ?? '')
		.split(',')
		.map(value => value.trim().toLowerCase())
		.filter(Boolean)

const createByteLimitTransform = (label: string, maxBytes: number) => {
	let totalBytes = 0
	return new Transform({
		transform(chunk, _encoding, callback) {
			totalBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk as Uint8Array)
			if (totalBytes > maxBytes) {
				callback(new Boom(`Link preview ${label} exceeds size limit`, { statusCode: 413 }))
				return
			}
			callback(null, chunk)
		}
	})
}

const createDecoder = (encoding: string): Transform | undefined => {
	switch (encoding) {
		case 'gzip':
			return createGunzip()
		case 'deflate':
			return createInflate()
		case 'br':
			return createBrotliDecompress()
		default:
			return undefined
	}
}

type HopResult =
	| { kind: 'redirect'; location: string }
	| { kind: 'response'; statusCode: number; headers: Record<string, string>; body: Buffer }

const fetchHop = (url: URL, headers: Record<string, string>, timeout: number, maxBytes: number): Promise<HopResult> => {
	return new Promise((resolve, reject) => {
		const transport = url.protocol === 'https:' ? https : http
		const signal = AbortSignal.timeout(timeout)
		let settled = false
		let request: http.ClientRequest | undefined
		let response: http.IncomingMessage | undefined
		const decoders: Transform[] = []

		const cleanup = () => {
			for (const decoder of decoders) {
				try {
					decoder.destroy()
				} catch {}
			}
			try {
				response?.destroy()
			} catch {}
			try {
				request?.destroy()
			} catch {}
		}

		const fail = (err: unknown) => {
			if (settled) {
				return
			}
			settled = true
			cleanup()
			reject(err instanceof Error ? err : new Error(String(err)))
		}

		const succeed = (result: HopResult) => {
			if (settled) {
				return
			}
			settled = true
			cleanup()
			resolve(result)
		}

		try {
			request = transport.request(
				url,
				{
					method: 'GET',
					headers,
					lookup: publicOnlyLookup,
					agent: false,
					signal
				},
				res => {
					response = res
					res.on('error', fail)

					const responseHeaders = normalizeResponseHeaders(res.headers)
					const statusCode = res.statusCode ?? 0

					if (REDIRECT_STATUSES.has(statusCode)) {
						const locationHeader = res.headers.location
						const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader
						if (!location) {
							fail(new Boom('Link preview redirect is missing a Location header', { statusCode: 502 }))
							return
						}
						res.resume()
						succeed({ kind: 'redirect', location })
						return
					}

					if (statusCode < 200 || statusCode >= 300) {
						res.resume()
						fail(new Boom(`Link preview page request failed with status ${statusCode}`, { statusCode }))
						return
					}

					const encodings = getContentEncodings(responseHeaders)
					for (const encoding of encodings.slice().reverse()) {
						if (encoding === 'identity') {
							continue
						}
						const decoder = createDecoder(encoding)
						if (!decoder) {
							fail(new Boom('Unsupported link preview content encoding', { statusCode: 502 }))
							return
						}
						decoders.push(decoder)
					}

					const chunks: Buffer[] = []
					const collector = new Writable({
						write(chunk, _encoding, callback) {
							chunks.push(Buffer.from(chunk))
							callback()
						}
					})
					const rawLimit = createByteLimitTransform('response', maxBytes)
					const decodedLimit = createByteLimitTransform('decoded response', maxBytes)

					pipeline([res, rawLimit, ...decoders, decodedLimit, collector])
						.then(() => {
							succeed({
								kind: 'response',
								statusCode,
								headers: responseHeaders,
								body: Buffer.concat(chunks)
							})
						})
						.catch(fail)
				}
			)

			request.on('error', fail)
			request.end()
		} catch (err) {
			fail(err)
		}
	})
}

const isHttpProtocol = (url: URL) => url.protocol === 'http:' || url.protocol === 'https:'

const parsePreviewUrl = (text: string): URL | undefined => {
	if (typeof text !== 'string') {
		return undefined
	}
	const trimmed = text.trim()
	if (!trimmed) {
		return undefined
	}
	let candidate = trimmed
	if (/\s/.test(trimmed)) {
		const match = trimmed.match(/https?:\/\/\S+/i)
		if (!match) {
			return undefined
		}
		candidate = match[0]
	} else {
		const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
		const looksLikeHostPort = /^(?:\[[0-9a-f:]+\]|[^/\s:]+):\d+(?:[/?#]|$)/i.test(trimmed)
		if (!hasScheme || looksLikeHostPort) {
			candidate = `https://${trimmed}`
		}
	}
	try {
		const parsed = new URL(candidate)
		return parsed.hostname ? parsed : undefined
	} catch {
		return undefined
	}
}

type FetchedResource = {
	url: string
	headers: Record<string, string>
	body: Buffer
}

type FetchedPage = {
	url: string
	headers: Record<string, string>
	data: string
}

const fetchSafeResource = async (
	initialUrl: URL,
	callerHeaders: Record<string, string>,
	initialOrigin: string,
	timeout: number,
	maxBytes: number
): Promise<FetchedResource> => {
	let currentUrl = initialUrl
	let redirects = 0

	for (;;) {
		if (!isHttpProtocol(currentUrl)) {
			throw new Boom('Link preview URL must use http or https', { statusCode: 400 })
		}
		await resolvePublicAddresses(currentUrl.hostname)
		const hopHeaders = headersForHop(currentUrl, initialOrigin, callerHeaders)
		const hop = await fetchHop(currentUrl, hopHeaders, timeout, maxBytes)

		if (hop.kind === 'redirect') {
			if (redirects >= MAX_REDIRECTS) {
				throw new Boom('Link preview exceeded the maximum number of redirects', { statusCode: 502 })
			}
			redirects += 1
			let nextUrl: URL
			try {
				nextUrl = new URL(hop.location, currentUrl)
			} catch {
				throw new Boom('Invalid link preview redirect location', { statusCode: 502 })
			}
			currentUrl = nextUrl
			continue
		}

		return {
			url: currentUrl.toString(),
			headers: hop.headers,
			body: hop.body
		}
	}
}

const fetchPreviewPage = async (
	initialUrl: URL,
	callerHeaders: Record<string, string>,
	timeout: number
): Promise<FetchedPage> => {
	const resource = await fetchSafeResource(initialUrl, callerHeaders, initialUrl.origin, timeout, MAX_HTML_BYTES)
	return {
		url: resource.url,
		headers: resource.headers,
		data: resource.body.toString('utf8')
	}
}

const fetchPreviewImage = async (
	imageUrlValue: string,
	callerHeaders: Record<string, string>,
	initialOrigin: string,
	timeout: number
): Promise<Buffer> => {
	let imageUrl: URL
	try {
		imageUrl = new URL(imageUrlValue)
	} catch {
		throw new Boom('Invalid link preview image URL', { statusCode: 400 })
	}

	const resource = await fetchSafeResource(imageUrl, callerHeaders, initialOrigin, timeout, MAX_IMAGE_BYTES)
	const contentType = (resource.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
	if (!contentType.startsWith('image/')) {
		throw new Boom('Link preview image has an unsupported content type', { statusCode: 400 })
	}

	return resource.body
}

const getHostFromUrl = (value: string): string | undefined => {
	try {
		return new URL(value).hostname
	} catch {
		return undefined
	}
}

/**
 * Given a piece of text, checks for any URL present, generates link preview for the same and returns it
 * Return undefined if the fetch failed or no URL was found
 * @param text first matched URL in text
 * @returns the URL info required to generate link preview
 */
export const getUrlInfo = async (
	text: string,
	opts: URLGenerationOptions = {
		thumbnailWidth: THUMBNAIL_WIDTH_PX,
		fetchOpts: { timeout: DEFAULT_FETCH_TIMEOUT_MS }
	}
): Promise<WAUrlInfo | undefined> => {
	if (opts.fetchOpts?.proxyUrl) {
		throw new Boom('proxyUrl is not supported by the safe link preview fetcher', {
			statusCode: 400
		})
	}

	let host: string | undefined
	try {
		const previewUrl = parsePreviewUrl(text)
		if (!previewUrl) {
			return undefined
		}
		host = previewUrl.hostname

		const callerHeaders = normalizeHeaders(opts.fetchOpts?.headers)
		const timeout = opts.fetchOpts?.timeout ?? DEFAULT_FETCH_TIMEOUT_MS
		const page = await fetchPreviewPage(previewUrl, callerHeaders, timeout)

		const { getPreviewFromContent } = await import('link-preview-js')
		const info = await getPreviewFromContent(
			{ url: page.url, headers: page.headers, data: page.data },
			{ ...opts.fetchOpts, headers: callerHeaders }
		)
		if (info && 'title' in info && info.title) {
			const [image] = info.images
			const urlInfo: WAUrlInfo = {
				'canonical-url': info.url,
				'matched-text': text,
				title: info.title,
				description: info.description,
				originalThumbnailUrl: image
			}

			if (image) {
				try {
					const imageBuffer = await fetchPreviewImage(image, callerHeaders, previewUrl.origin, timeout)
					if (opts.uploadImage) {
						const { imageMessage } = await prepareWAMessageMedia(
							{ image: imageBuffer },
							{
								upload: opts.uploadImage,
								mediaTypeOverride: 'thumbnail-link',
								options: opts.fetchOpts
							}
						)
						urlInfo.jpegThumbnail = imageMessage?.jpegThumbnail ? Buffer.from(imageMessage.jpegThumbnail) : undefined
						urlInfo.highQualityThumbnail = imageMessage || undefined
					} else {
						const { buffer } = await extractImageThumb(imageBuffer, opts.thumbnailWidth)
						urlInfo.jpegThumbnail = buffer
					}
				} catch (err) {
					opts.logger?.debug({ err, host: getHostFromUrl(image) }, 'error in generating link preview thumbnail')
				}
			}

			return urlInfo
		}
	} catch (err) {
		opts.logger?.debug({ err, host }, 'error in generating link preview')
	}
}
