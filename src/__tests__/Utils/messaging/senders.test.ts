import { proto } from '../../../../WAProto'
import { sendButton } from '../../../Utils/messaging/senders'
import { MessageBuilder } from '../../../Utils/messaging/message-builder'
import type { FurinaSocket } from '../../../Utils/messaging/types'
import type { MessageRelayOptions } from '../../../Types'

const DM_JID = '6281234567890@s.whatsapp.net'

const makeSock = () => {
	const calls: { jid: string; content: proto.IMessage; options?: MessageRelayOptions }[] = []
	const sock = {
		relayMessage: async (jid: string, content: proto.IMessage, options?: MessageRelayOptions) => {
			calls.push({ jid, content, options })
			return { key: { id: `M${calls.length}`, remoteJid: jid } }
		},
		waUploadToServer: async () => ({ mediaUrl: 'https://mmg/x', directPath: '/x' })
	} as unknown as FurinaSocket

	return { sock, calls }
}

describe('native flow payloads', () => {
	it('sets messageVersion 1 in sendButton and sends only biz for a DM reply button', async () => {
		const { sock, calls } = makeSock()

		await sendButton(sock, DM_JID, {
			text: 'Menu',
			buttons: [{ type: 'reply', id: 'menu', text: 'Menu' }]
		})

		const call = calls[0]
		if (!call) throw new Error('relayMessage was not called')

		expect(call.content.interactiveMessage?.nativeFlowMessage?.messageVersion).toBe(1)
		expect(call.options?.additionalNodes?.map(node => node.tag)).toEqual(['biz'])
	})

	it('sets messageVersion 1 in the MessageBuilder buttons path', () => {
		const built = new MessageBuilder().setText('Menu').addButton({ type: 'reply', id: 'menu', text: 'Menu' }).build()
		const content = built.content as proto.IMessage

		expect(content.interactiveMessage?.nativeFlowMessage?.messageVersion).toBe(1)
	})
})
