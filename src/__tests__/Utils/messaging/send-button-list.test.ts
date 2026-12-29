import { jest } from '@jest/globals'
import { sendButton } from '../../../Utils/messaging/senders'
import type { FurinaSocket } from '../../../Utils/messaging/types'
import type { WAMessage } from '../../../Types'

const JID = '15550000001@s.whatsapp.net'
const bizNode = { tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }

const setup = () => {
	const calls: { jid: string; content: any; opts: any }[] = []
	const sock = {
		relayMessage: jest.fn(async (jid: string, content: any, opts?: any) => {
			calls.push({ jid, content, opts })
			return { key: { id: 'MOCK', remoteJid: jid } } as WAMessage
		})
	} as unknown as FurinaSocket

	return { sock, calls }
}

const listButton = {
	type: 'list' as const,
	title: 'Buka menu',
	sections: [{ title: 'Panas', rows: [{ id: 'tea', title: 'Teh' }] }]
}

describe('sendButton single list button routing', () => {
	it('routes a single list button to listMessage SINGLE_SELECT', async () => {
		const { sock, calls } = setup()

		await sendButton(sock, JID, {
			text: 'Pilih minuman',
			footer: 'Kafe',
			header: { title: 'Menu' },
			buttons: [listButton]
		})

		expect(calls).toHaveLength(1)
		const content = calls[0]!.content
		expect(content).toEqual({
			listMessage: {
				listType: 1,
				title: 'Menu',
				description: 'Pilih minuman',
				buttonText: 'Buka menu',
				footerText: 'Kafe',
				sections: [{ title: 'Panas', rows: [{ rowId: 'tea', title: 'Teh', description: '' }] }]
			}
		})
		expect(content.interactiveMessage).toBeUndefined()
		expect(calls[0]!.opts.additionalNodes).toEqual([bizNode])
	})

	it('rejects media header for a list button', async () => {
		const { sock } = setup()

		await expect(
			sendButton(sock, JID, {
				text: 'x',
				header: { title: 'Menu', image: Buffer.from('img') },
				buttons: [listButton]
			})
		).rejects.toThrow('list tidak mendukung header media atau viewOnce')
	})

	it('rejects viewOnce for a list button', async () => {
		const { sock } = setup()

		await expect(sendButton(sock, JID, { text: 'x', viewOnce: true, buttons: [listButton] })).rejects.toThrow(
			'list tidak mendukung header media atau viewOnce'
		)
	})

	it('rejects a list button mixed with another button type', async () => {
		const { sock } = setup()

		await expect(
			sendButton(sock, JID, {
				text: 'x',
				buttons: [listButton, { type: 'reply', id: 'yes', text: 'Yes' }]
			})
		).rejects.toThrow('button list tidak bisa dicampur dengan button lain')
	})

	it('rejects two list buttons', async () => {
		const { sock } = setup()

		await expect(sendButton(sock, JID, { text: 'x', buttons: [listButton, listButton] })).rejects.toThrow(
			'button list tidak bisa dicampur dengan button lain'
		)
	})
})
