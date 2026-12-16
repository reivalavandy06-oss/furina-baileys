// Builds minimal audio files, with only the headers the duration reader looks at filled in

// ---------------------------------------------------------------- Ogg

const OGG_CRC_TABLE = Array.from({ length: 256 }, (_, i) => {
	let value = i << 24
	for (let bit = 0; bit < 8; bit++) {
		value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1
	}

	return value >>> 0
})

const oggCrc = (data: Buffer) => {
	let crc = 0
	for (const byte of data) {
		crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]!) >>> 0
	}

	return crc
}

/** one Ogg page holding `payload` as a single packet (or the start of one, if longer than 255 * 254 bytes) */
export const oggPage = ({
	payload,
	granule,
	serial = 0x1234,
	sequence = 0,
	headerType = 0,
	badCrc = false
}: {
	payload: Buffer
	/** -1 means no packet ends on the page */
	granule: number
	serial?: number
	sequence?: number
	headerType?: number
	badCrc?: boolean
}) => {
	const lacing: number[] = []
	let left = payload.length
	while (left >= 255 && lacing.length < 254) {
		lacing.push(255)
		left -= 255
	}

	lacing.push(Math.min(left, 255))
	const header = Buffer.alloc(27 + lacing.length)
	header.write('OggS', 0, 'latin1')
	header[5] = headerType
	header.writeBigInt64LE(BigInt(granule), 6)
	header.writeUInt32LE(serial, 14)
	header.writeUInt32LE(sequence, 18)
	header[26] = lacing.length
	lacing.forEach((value, i) => (header[27 + i] = value))
	const page = Buffer.concat([
		header,
		payload.subarray(
			0,
			lacing.reduce((sum, value) => sum + value, 0)
		)
	])
	page.writeUInt32LE((oggCrc(page) ^ (badCrc ? 1 : 0)) >>> 0, 22)
	return page
}

export const opusHead = (preSkip: number) => {
	const data = Buffer.alloc(19)
	data.write('OpusHead', 0, 'latin1')
	data[8] = 1 // version
	data[9] = 1 // channels
	data.writeUInt16LE(preSkip, 10)
	data.writeUInt32LE(48000, 12) // input sample rate, informational only
	return data
}

/** an Ogg stream: the identification header page, a page of "audio", then a last page at `lastGranule` */
export const oggFile = (head: Buffer, lastGranule: number, { serial = 0x1234 } = {}) =>
	Buffer.concat([
		oggPage({ payload: head, granule: 0, serial, headerType: 0x02 }),
		oggPage({ payload: Buffer.alloc(300, 1), granule: Math.floor(lastGranule / 2), serial, sequence: 1 }),
		oggPage({ payload: Buffer.alloc(200, 2), granule: lastGranule, serial, sequence: 2, headerType: 0x04 })
	])
