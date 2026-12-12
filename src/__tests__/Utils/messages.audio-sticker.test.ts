import { proto } from '../../../WAProto/index.js'
import { extractMessageContent, getContentType, normalizeMessageContent } from '../../Utils/messages'
import { isRealMessage } from '../../Utils/process-message'
import type { WAMessage } from '../../Types'

const decodeMessage = (message: proto.IMessage): proto.IMessage =>
	proto.Message.decode(proto.Message.encode(message).finish())

const soundSticker = (): proto.IMessage =>
	decodeMessage({
		messageContextInfo: { messageSecret: new Uint8Array(32) },
		audioStickerMessage: {
			message: {
				stickerMessage: {
					url: 'https://example.test/sticker',
					mimetype: 'image/webp',
					directPath: '/v/sticker',
					mediaKey: new Uint8Array(32),
					isAnimated: true,
					audioMessage: {
						url: 'https://example.test/audio',
						mimetype: 'audio/ogg; codecs=opus',
						directPath: '/v/audio',
						mediaKey: new Uint8Array(32),
						seconds: 5
					}
				}
			}
		}
	})

describe('sound sticker receive normalization', () => {
	it('normalizes audioStickerMessage to stickerMessage', () => {
		const raw = soundSticker()
		const normalized = normalizeMessageContent(raw)

		expect(normalized).toBeDefined()
		expect(getContentType(normalized)).toBe('stickerMessage')
		expect(normalized?.stickerMessage?.audioMessage?.mimetype).toBe('audio/ogg; codecs=opus')
		expect(normalized?.stickerMessage?.audioMessage?.seconds).toBe(5)
	})

	it('extractMessageContent also returns stickerMessage', () => {
		const extracted = extractMessageContent(soundSticker())

		expect(getContentType(extracted)).toBe('stickerMessage')
	})

	it('isRealMessage accepts normalized sound sticker payload', () => {
		const message = {
			key: { remoteJid: '123@g.us', id: 'ABC', fromMe: false },
			message: soundSticker()
		} as WAMessage

		expect(isRealMessage(message)).toBe(true)
	})

	it('keeps a normal sticker as stickerMessage', () => {
		const sticker = decodeMessage({
			stickerMessage: {
				url: 'https://example.test/plain-sticker',
				mimetype: 'image/webp',
				directPath: '/v/plain-sticker',
				mediaKey: new Uint8Array(32),
				isAnimated: false
			}
		})

		expect(getContentType(normalizeMessageContent(sticker))).toBe('stickerMessage')
	})

	it('does not unwrap audioStickerPackMessage', () => {
		const pack = decodeMessage({
			audioStickerPackMessage: {
				message: {
					stickerPackMessage: {
						name: 'test-pack'
					}
				}
			}
		})

		expect(getContentType(normalizeMessageContent(pack))).toBe('audioStickerPackMessage')
	})
})
