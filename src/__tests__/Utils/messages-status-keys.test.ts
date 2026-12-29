import { generateWAMessageContent } from '../../Utils/messages'

const GROUP = '120363000000001@g.us'
const STATUS = 'status@broadcast'
const VIEWER_DEVICE = '200000000002:4@lid'
const VIEWER = '200000000002@lid'
const opts = (jid: string) => ({ jid, upload: async () => ({ mediaUrl: '', directPath: '' }) })

describe('generateWAMessageContent status/group key normalization', () => {
	it('fills remoteJid and normalizes participant in a group/status reaction key', async () => {
		const groupReact = await generateWAMessageContent(
			{ react: { text: '❤️', key: { fromMe: false, id: 'G1', participant: VIEWER_DEVICE } } },
			opts(GROUP)
		)
		expect(groupReact.reactionMessage?.key).toMatchObject({
			remoteJid: GROUP,
			fromMe: false,
			id: 'G1',
			participant: VIEWER
		})

		const statusReact = await generateWAMessageContent(
			{ react: { text: '', key: { remoteJid: STATUS, fromMe: false, id: 'S1', participant: VIEWER_DEVICE } } },
			opts(STATUS)
		)
		expect(statusReact.reactionMessage?.key).toMatchObject({
			remoteJid: STATUS,
			participant: VIEWER
		})
	})

	it('leaves a DM reaction key untouched', async () => {
		const key = { remoteJid: '5511999999999@s.whatsapp.net', fromMe: false, id: 'D1' }
		const dm = await generateWAMessageContent({ react: { text: '👍', key } }, opts(key.remoteJid))
		expect(dm.reactionMessage?.key).toEqual(key)
	})

	it('fills remoteJid and normalizes participant in a delete key without mutating the caller key', async () => {
		const callerKey = { fromMe: false, id: 'DEL1', participant: VIEWER_DEVICE }
		const content = await generateWAMessageContent({ delete: callerKey }, opts(GROUP))

		expect(content.protocolMessage?.key).toMatchObject({
			remoteJid: GROUP,
			fromMe: false,
			id: 'DEL1',
			participant: VIEWER
		})
		expect(callerKey).toEqual({ fromMe: false, id: 'DEL1', participant: VIEWER_DEVICE })
	})

	it('keeps an explicit delete remoteJid and fills it from options.jid when missing', async () => {
		const explicit = await generateWAMessageContent(
			{ delete: { remoteJid: STATUS, fromMe: true, id: 'DEL2' } },
			opts(GROUP)
		)
		expect(explicit.protocolMessage?.key).toMatchObject({ remoteJid: STATUS, id: 'DEL2' })

		const filled = await generateWAMessageContent({ delete: { fromMe: true, id: 'DEL3' } }, opts(STATUS))
		expect(filled.protocolMessage?.key).toMatchObject({ remoteJid: STATUS, id: 'DEL3' })
	})
})
