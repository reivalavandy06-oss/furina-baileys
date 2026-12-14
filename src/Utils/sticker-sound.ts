import { Boom } from '@hapi/boom'
import type { WAMediaUpload, WAMessageContent } from '../Types'
import { isJidBot, isJidMetaAI, isJidNewsletter, isJidStatusBroadcast } from '../WABinary'
import { getAudioDuration, getStream } from './messages-media'

/** WAWebSoundStickerUtils.MAX_STICKER_AUDIO_BYTES */
const MAX_STICKER_SOUND_BYTES = 1_000_000

/** default of WA Web's `sound_sticker_max_sound_duration_ms` */
const MAX_STICKER_SOUND_SECONDS = 30

/** WA Web never attaches a sound in channels, statuses or bot chats (WAWebSoundStickerUtils.canCarryStickerAudio) */
export const canCarryStickerSound = (jid: string | undefined) =>
	!jid || !(isJidNewsletter(jid) || isJidStatusBroadcast(jid) || isJidBot(jid) || isJidMetaAI(jid))

/** WA Web plays Opus in Ogg; MP4/M4A containers are rejected here because playback failed on the verified target client */
const detectSoundMimetype = (sound: Buffer) => {
	if (sound.toString('latin1', 0, 4) === 'OggS' && sound.subarray(0, 512).includes('OpusHead')) {
		return 'audio/ogg; codecs=opus'
	}

	if (sound.toString('latin1', 4, 8) === 'ftyp') {
		// MP4/M4A audio uploads fine, but playback failed on the verified target client ("cannot play the sticker
		// sound") for both AAC-in-MP4 and Opus-in-MP4, so it is rejected instead of silently failing to play
		throw new Boom('Sticker sound must be Ogg Opus; MP4/M4A is not supported', { statusCode: 400 })
	}
}

/** Reads a sticker's sound and checks the limits past which WhatsApp Web would drop it */
export const readStickerSound = async (sound: WAMediaUpload, opts?: RequestInit) => {
	const { stream } = await getStream(sound, opts)
	const chunks: Buffer[] = []
	let length = 0
	for await (const chunk of stream) {
		length += chunk.length
		if (length > MAX_STICKER_SOUND_BYTES) {
			// leaving the loop early destroys the stream
			throw new Boom('Sticker sound must not be larger than 1 MB', { statusCode: 400 })
		}

		chunks.push(Buffer.from(chunk))
	}

	const audio = Buffer.concat(chunks)
	const mimetype = detectSoundMimetype(audio)
	if (!mimetype) {
		throw new Boom('Sticker sound must be Ogg Opus audio', { statusCode: 400 })
	}

	let duration: number | undefined
	try {
		duration = await getAudioDuration(audio)
	} catch {
		duration = undefined
	}

	if (!duration || duration > MAX_STICKER_SOUND_SECONDS) {
		throw new Boom(`Sticker sound must be readable and at most ${MAX_STICKER_SOUND_SECONDS} seconds long`, {
			statusCode: 400,
			data: { duration }
		})
	}

	return { audio, mimetype, seconds: Math.ceil(duration) }
}

/** Wraps a sticker that has a sound in `audioStickerMessage`, as WAWebE2EProtoGenerator does */
export const wrapSoundSticker = (content: WAMessageContent): WAMessageContent => {
	const { stickerMessage, ...rest } = content
	return stickerMessage?.audioMessage ? { ...rest, audioStickerMessage: { message: { stickerMessage } } } : content
}
