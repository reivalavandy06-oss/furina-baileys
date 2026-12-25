import { proto } from '../../../WAProto/index.js'
import type { WAMessage } from '../../Types'
import { generateWAMessageContent, generateWAMessageFromContent } from '../../Utils/messages'

const upload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' })

const PDF_URL = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64')
const ME = '15550000001:1@s.whatsapp.net'
const CONTACT = '15550000002@s.whatsapp.net'

const makeQuoted = (overrides: Partial<WAMessage> = {}): WAMessage =>
	({
		key: { remoteJid: CONTACT, id: 'QUOTED_1', fromMe: false },
		message: { extendedTextMessage: { text: 'hello' } },
		messageTimestamp: 1,
		...overrides
	}) as WAMessage

describe('document details', () => {
	it('sets title from fileName and carries jpegThumbnail and pageCount', async () => {
		const content = await generateWAMessageContent(
			{
				document: { url: PDF_URL },
				mimetype: 'application/pdf',
				fileName: 'report.pdf',
				jpegThumbnail: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
				pageCount: 3
			},
			{ upload } as never
		)
		const doc = content.documentMessage ?? content.documentWithCaptionMessage?.message?.documentMessage
		expect(doc?.title).toBe('report.pdf')
		expect(Buffer.from(doc?.jpegThumbnail as Uint8Array)).toEqual(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
		expect(doc?.pageCount).toBe(3)
	})
})

describe('quoted message handling', () => {
	it('throws when quoted has no key', () => {
		expect(() =>
			generateWAMessageFromContent(
				CONTACT,
				{ extendedTextMessage: { text: 'hi' } },
				{ userJid: ME, quoted: { message: { conversation: 'x' } } as never }
			)
		).toThrow(/quoted needs the `key` and `message`/)
	})

	it('warns and sends without a quote when quoted has no content', () => {
		const warnings: unknown[] = []
		const logger = { warn: (...args: unknown[]) => warnings.push(args), debug: () => {}, info: () => {}, error: () => {} }
		const { message } = generateWAMessageFromContent(
			CONTACT,
			{ extendedTextMessage: { text: 'hi' } },
			{ userJid: ME, quoted: makeQuoted({ message: undefined }), logger: logger as never }
		)
		expect(warnings).toHaveLength(1)
		expect((message as proto.IMessage).extendedTextMessage?.contextInfo).toBeUndefined()
	})
})
