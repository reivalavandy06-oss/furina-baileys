import $protobuf from 'protobufjs/minimal.js'
import { proto } from '../../../WAProto/index.js'

const { Reader, Writer } = $protobuf

const firstTag = (bytes: Uint8Array) => Reader.create(bytes).uint32()

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')

describe('WAProto StickerAudio message schema (Batch 0a)', () => {
	describe('pollResultSnapshotMessageV3 compatibility', () => {
		it('decodes legacy tag 914 payloads', () => {
			const nested = Writer.create()
			nested.uint32(10).string('legacy-poll')
			const outer = Writer.create()
			outer.uint32(914).bytes(nested.finish())
			const bytes = outer.finish()

			expect(Array.from(bytes.slice(0, 2))).toEqual([0x92, 0x07])

			const decoded = proto.Message.decode(bytes)
			expect(decoded.pollResultSnapshotMessageV3?.name).toBe('legacy-poll')
		})

		it('still encodes V3 with tag 914, not 922', () => {
			const message = proto.Message.create({
				pollResultSnapshotMessageV3: { name: 'legacy-poll' }
			})
			const bytes = proto.Message.encode(message).finish()

			expect(firstTag(bytes)).toBe(914)
			expect(Array.from(bytes.slice(0, 2))).toEqual([0x92, 0x07])
		})
	})

	describe('audioStickerMessage', () => {
		it('encodes and decodes the FutureProofMessage wrapper with tag 1074', () => {
			const message = proto.Message.create({
				audioStickerMessage: {
					message: {
						stickerMessage: {
							audioMessage: {
								url: 'https://example.test/audio.enc',
								mimetype: 'audio/ogg; codecs=opus',
								fileSha256: Uint8Array.from([1, 2, 3, 4]),
								mediaKey: Uint8Array.from([5, 6, 7, 8]),
								directPath: '/v/t62.7117-24/audio',
								fileLength: 1234
							}
						}
					}
				}
			})

			const bytes = proto.Message.encode(message).finish()
			expect(firstTag(bytes)).toBe(1074)
			expect(Array.from(bytes.slice(0, 2))).toEqual([0xb2, 0x08])

			const decoded = proto.Message.decode(bytes)
			const audio = decoded.audioStickerMessage?.message?.stickerMessage?.audioMessage
			expect(audio?.url).toBe('https://example.test/audio.enc')
			expect(audio?.mimetype).toBe('audio/ogg; codecs=opus')
			expect(hex(audio?.fileSha256 ?? new Uint8Array())).toBe('01020304')
			expect(hex(audio?.mediaKey ?? new Uint8Array())).toBe('05060708')
			expect(audio?.directPath).toBe('/v/t62.7117-24/audio')
			expect(String(audio?.fileLength)).toBe('1234')
		})
	})

	describe('audioStickerPackMessage', () => {
		it('encodes and decodes the FutureProofMessage wrapper with tag 1138', () => {
			const message = proto.Message.create({
				audioStickerPackMessage: {
					message: {
						stickerPackMessage: {
							name: 'audio-pack'
						}
					}
				}
			})

			const bytes = proto.Message.encode(message).finish()
			expect(firstTag(bytes)).toBe(1138)
			expect(Array.from(bytes.slice(0, 2))).toEqual([0xf2, 0x08])

			const decoded = proto.Message.decode(bytes)
			expect(decoded.audioStickerPackMessage?.message?.stickerPackMessage?.name).toBe('audio-pack')
		})
	})

	describe('StickerMessage audio fields', () => {
		it('round-trips audioMessage with tag 210', () => {
			const sticker = proto.Message.StickerMessage.create({
				audioMessage: {
					url: 'https://example.test/sticker-audio.enc'
				}
			})
			const bytes = proto.Message.StickerMessage.encode(sticker).finish()
			expect(firstTag(bytes)).toBe(210)
			expect(Array.from(bytes.slice(0, 2))).toEqual([0xd2, 0x01])

			const decoded = proto.Message.StickerMessage.decode(bytes)
			expect(decoded.audioMessage?.url).toBe('https://example.test/sticker-audio.enc')
			expect(decoded.audio).toBe('audioMessage')
		})

		it('round-trips premium and emojis with tags 192 and 202', () => {
			const sticker = proto.Message.StickerMessage.create({
				premium: 7,
				emojis: '🔥'
			})
			const bytes = proto.Message.StickerMessage.encode(sticker).finish()

			const reader = Reader.create(bytes)
			expect(reader.uint32()).toBe(192)
			expect(reader.int32()).toBe(7)
			expect(reader.uint32()).toBe(202)
			expect(reader.string()).toBe('🔥')

			const decoded = proto.Message.StickerMessage.decode(bytes)
			expect(decoded.premium).toBe(7)
			expect(decoded.emojis).toBe('🔥')
		})
	})

	describe('AudioMessage.caption', () => {
		it('round-trips caption with tag 194', () => {
			const audio = proto.Message.AudioMessage.create({ caption: 'sound sticker' })
			const bytes = proto.Message.AudioMessage.encode(audio).finish()
			expect(firstTag(bytes)).toBe(194)
			expect(Array.from(bytes.slice(0, 2))).toEqual([0xc2, 0x01])

			const decoded = proto.Message.AudioMessage.decode(bytes)
			expect(decoded.caption).toBe('sound sticker')
		})
	})

	describe('legacy compatibility', () => {
		it('keeps LID migration payload types', () => {
			expect(proto.LIDMigrationMappingSyncPayload).toBeDefined()
			expect(proto.LIDMigrationMapping).toBeDefined()
		})

		it('keeps mediaKeyDomain on AudioMessage and StickerMessage', () => {
			const audio = proto.Message.AudioMessage.create({ mediaKeyDomain: 1 as proto.Message.MediaKeyDomain })
			const sticker = proto.Message.StickerMessage.create({ mediaKeyDomain: 1 as proto.Message.MediaKeyDomain })

			expect(audio.mediaKeyDomain).toBe(1)
			expect(sticker.mediaKeyDomain).toBe(1)
		})
	})
})
