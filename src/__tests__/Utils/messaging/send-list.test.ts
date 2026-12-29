import { jest } from '@jest/globals'
import { sendList, sendProductList } from '../../../Utils/messaging/senders'
import type { FurinaSocket } from '../../../Utils/messaging/types'
import type { WAMessage } from '../../../Types'
import type { BinaryNode } from '../../../WABinary'

const JID = '15550000001@s.whatsapp.net'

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

const bizNode = { tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }

describe('sendList as listMessage', () => {
	it('sends SINGLE_SELECT listMessage with sections and rows', async () => {
		const { sock, calls } = setup()

		await sendList(sock, JID, {
			title: 'Menu',
			description: 'Pilih minuman',
			buttonText: 'Buka menu',
			footer: 'Kafe',
			sections: [
				{
					title: 'Panas',
					rows: [
						{ id: 'tea', title: 'Teh', description: 'Teh hitam' },
						{ id: 'coffee', title: 'Kopi', header: 'diabaikan di wire' }
					]
				}
			]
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
				sections: [
					{
						title: 'Panas',
						rows: [
							{ rowId: 'tea', title: 'Teh', description: 'Teh hitam' },
							{ rowId: 'coffee', title: 'Kopi', description: '' }
						]
					}
				]
			}
		})
		expect(content.interactiveMessage).toBeUndefined()
		expect(JSON.stringify(content)).not.toContain('native_flow')
	})

	it('adds the product_list biz node and keeps caller additionalNodes', async () => {
		const { sock, calls } = setup()
		const callerNode: BinaryNode = { tag: 'foo', attrs: { bar: '1' } }

		await sendList(
			sock,
			JID,
			{ buttonText: 'Buka', sections: [{ title: 'A', rows: [{ id: 'a', title: 'A' }] }] },
			{ additionalNodes: [callerNode] }
		)

		expect(calls[0]!.opts.additionalNodes).toEqual([bizNode, callerNode])
	})

	it('rejects empty sections', async () => {
		const { sock } = setup()

		await expect(sendList(sock, JID, { buttonText: 'Buka', sections: [] })).rejects.toThrow(
			'list butuh minimal 1 section & 1 row'
		)
	})

	it('rejects a section without rows', async () => {
		const { sock } = setup()

		await expect(
			sendList(sock, JID, { buttonText: 'Buka', sections: [{ title: 'Kosong', rows: [] }] })
		).rejects.toThrow('list butuh minimal 1 section & 1 row')
	})

	it('rejects more than 10 rows in total', async () => {
		const { sock } = setup()
		const rows = Array.from({ length: 11 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}` }))

		await expect(
			sendList(sock, JID, { buttonText: 'Buka', sections: [{ title: 'Banyak', rows }] })
		).rejects.toThrow('list maksimal 10 row total')
	})

	it('rejects duplicate row ids across sections', async () => {
		const { sock } = setup()

		await expect(
			sendList(sock, JID, {
				buttonText: 'Buka',
				sections: [
					{ title: 'A', rows: [{ id: 'dup', title: 'Satu' }] },
					{ title: 'B', rows: [{ id: 'dup', title: 'Dua' }] }
				]
			})
		).rejects.toThrow('list: id duplikat "dup"')
	})
})

describe('sendProductList (P8a unchanged)', () => {
	it('still sends PRODUCT_LIST listMessage with the biz node', async () => {
		const { sock, calls } = setup()

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: ['p1'] }]
		})

		expect(calls[0]!.content.listMessage.listType).toBe(2)
		expect(calls[0]!.opts.additionalNodes).toEqual([bizNode])
	})
})
