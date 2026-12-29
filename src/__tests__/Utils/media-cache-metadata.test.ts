import { proto } from '../../../WAProto/index.js'
import type { AnyMessageContent } from '../../Types'
import { assertMediaContent, generateWAMessageContent } from '../../Utils/messages'

const upload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' })

const URLS = {
	document: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64'),
	image: 'data:image/jpeg;base64,' + Buffer.from('not a real image').toString('base64'),
	audio: 'data:audio/ogg;base64,' + Buffer.from('not real audio').toString('base64'),
	video: 'data:video/mp4;base64,' + Buffer.from('not a real video').toString('base64')
}

/** sends the same URL twice with one media cache and returns both messages */
const sendTwice = async (first: AnyMessageContent, second: AnyMessageContent) => {
	const store = new Map<string, unknown>()
	const mediaCache = {
		get: <T>(key: string) => store.get(key) as T | undefined,
		set: (key: string, value: unknown) => void store.set(key, value),
		del: (key: string) => void store.delete(key),
		flushAll: () => store.clear()
	}
	const options = { upload, mediaCache, userJid: '15550000001@s.whatsapp.net' }
	const sent = await generateWAMessageContent(first, options as never)
	const next = await generateWAMessageContent(second, options as never)
	return [sent, next].map(message => proto.Message.decode(proto.Message.encode(message).finish()))
}

describe('media cache metadata', () => {
	it('does not put the caption or mentions of an earlier document in the next one', async () => {
		const document = { url: URLS.document }
		const [first, second] = await sendTwice(
			{
				document,
				mimetype: 'application/pdf',
				caption: 'for Alice',
				contextInfo: { mentionedJid: ['15550000002@s.whatsapp.net'], isForwarded: true }
			},
			{ document, mimetype: 'application/pdf' }
		)

		expect(
			(first!.documentMessage ?? first!.documentWithCaptionMessage?.message?.documentMessage)?.caption
		).toBe('for Alice')
		const next = second!.documentMessage ?? second!.documentWithCaptionMessage?.message?.documentMessage
		expect(next?.directPath).toBe('/x')
		expect(next?.caption).toBeFalsy()
		expect(next?.contextInfo?.mentionedJid ?? []).toEqual([])
		expect(next?.contextInfo?.isForwarded).toBeFalsy()
	})

	it('does not play a video as a GIF because an earlier message did', async () => {
		const video = { video: { url: URLS.video }, seconds: 1, width: 1, height: 1 }
		const [first, second] = await sendTwice({ ...video, gifPlayback: true }, video)
		expect(first!.videoMessage?.gifPlayback).toBe(true)
		expect(second!.videoMessage?.directPath).toBe('/x')
		expect(second!.videoMessage?.gifPlayback).toBeFalsy()
	})

	it.each([
		[true, true],
		[true, false],
		[false, true]
	])('sends each one in its own shape (video note: %s, then %s)', async (firstPtv, secondPtv) => {
		const video = { video: { url: URLS.video }, seconds: 1, width: 1, height: 1 }
		const messages = await sendTwice({ ...video, ptv: firstPtv }, { ...video, ptv: secondPtv })
		for (const [i, ptv] of [firstPtv, secondPtv].entries()) {
			expect((ptv ? messages[i]!.ptvMessage : messages[i]!.videoMessage)?.directPath).toBe('/x')
			expect(ptv ? messages[i]!.videoMessage : messages[i]!.ptvMessage).toBeFalsy()
		}
	})

	it('treats a video note as media', () => {
		const ptvMessage = { directPath: '/x', mediaKey: new Uint8Array(32) }
		expect(assertMediaContent({ ptvMessage })).toBe(ptvMessage)
	})
})
