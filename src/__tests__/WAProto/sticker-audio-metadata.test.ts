import $protobuf from 'protobufjs/minimal.js'
import { proto } from '../../../WAProto/index.js'

const { Reader } = $protobuf

const firstTag = (bytes: Uint8Array) => Reader.create(bytes).uint32()

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')

describe('WAProto StickerAudio metadata schema (Batch 0b)', () => {
	describe('StickerAudio', () => {
		it('is defined and round-trips all fields', () => {
			const original = proto.StickerAudio.create({
				url: 'https://example.test/sticker-audio.enc',
				mimetype: 'audio/ogg; codecs=opus',
				fileSha256: Uint8Array.from([1, 2, 3, 4]),
				fileLength: 987654321,
				seconds: 12,
				mediaKey: Uint8Array.from([5, 6, 7, 8]),
				fileEncSha256: Uint8Array.from([9, 10, 11, 12]),
				directPath: '/v/t62.7117-24/sticker-audio',
				mediaKeyTimestamp: 1700000000,
				waveform: Uint8Array.from([13, 14, 15, 16])
			})

			const bytes = proto.StickerAudio.encode(original).finish()
			const decoded = proto.StickerAudio.decode(bytes)

			expect(decoded.url).toBe('https://example.test/sticker-audio.enc')
			expect(decoded.mimetype).toBe('audio/ogg; codecs=opus')
			expect(hex(decoded.fileSha256 ?? new Uint8Array())).toBe('01020304')
			expect(String(decoded.fileLength)).toBe('987654321')
			expect(decoded.seconds).toBe(12)
			expect(hex(decoded.mediaKey ?? new Uint8Array())).toBe('05060708')
			expect(hex(decoded.fileEncSha256 ?? new Uint8Array())).toBe('090a0b0c')
			expect(decoded.directPath).toBe('/v/t62.7117-24/sticker-audio')
			expect(String(decoded.mediaKeyTimestamp)).toBe('1700000000')
			expect(hex(decoded.waveform ?? new Uint8Array())).toBe('0d0e0f10')
		})

		it('encodes url with tag 10', () => {
			const audio = proto.StickerAudio.create({ url: 'https://example.test/audio.enc' })
			const bytes = proto.StickerAudio.encode(audio).finish()

			expect(firstTag(bytes)).toBe(10)
		})

		it('encodes waveform with tag 154', () => {
			const audio = proto.StickerAudio.create({ waveform: Uint8Array.from([1, 2, 3]) })
			const bytes = proto.StickerAudio.encode(audio).finish()

			expect(firstTag(bytes)).toBe(154)
		})
	})

	describe('StickerMetadata.audio', () => {
		it('round-trips with tag 122', () => {
			const metadata = proto.StickerMetadata.create({
				audio: { url: 'https://example.test/metadata-audio.enc' }
			})
			const bytes = proto.StickerMetadata.encode(metadata).finish()

			expect(firstTag(bytes)).toBe(122)

			const decoded = proto.StickerMetadata.decode(bytes)
			expect(decoded.audio?.url).toBe('https://example.test/metadata-audio.enc')
		})
	})

	describe('StickerAction.audio', () => {
		it('round-trips with tag 114', () => {
			const action = proto.SyncActionValue.StickerAction.create({
				audio: { url: 'https://example.test/action-audio.enc' }
			})
			const bytes = proto.SyncActionValue.StickerAction.encode(action).finish()

			expect(firstTag(bytes)).toBe(114)

			const decoded = proto.SyncActionValue.StickerAction.decode(bytes)
			expect(decoded.audio?.url).toBe('https://example.test/action-audio.enc')
		})
	})

	describe('legacy compatibility', () => {
		it('keeps V3 encoded with tag 914', () => {
			const message = proto.Message.create({
				pollResultSnapshotMessageV3: { name: 'legacy-poll' }
			})
			const bytes = proto.Message.encode(message).finish()

			expect(firstTag(bytes)).toBe(914)
		})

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
