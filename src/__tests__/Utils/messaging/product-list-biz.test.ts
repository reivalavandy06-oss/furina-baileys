import { jest } from '@jest/globals'
import { sendProductList } from '../../../Utils/messaging/senders'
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


describe('sendProductList biz node', () => {
	it('adds <biz><list type="product_list" v="2"/></biz> to outgoing listMessage', async () => {
		const { sock, calls } = setup()

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: ['p1', 'p2'] }]
		})

		expect(calls).toHaveLength(1)
		expect(calls[0]!.content.listMessage.listType).toBe(2)
		expect(calls[0]!.content.listMessage.productListInfo.productSections).toEqual([
			{ title: 'Sepatu', products: [{ productId: 'p1' }, { productId: 'p2' }] }
		])
		expect(calls[0]!.opts.additionalNodes).toEqual([
			{ tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }
		])
	})

	it('keeps caller additionalNodes alongside the biz node', async () => {
		const { sock, calls } = setup()
		const callerNode: BinaryNode = { tag: 'foo', attrs: { bar: '1' } }

		await sendProductList(
			sock,
			JID,
			{ title: 'Katalog', sections: [{ title: 'A', productIds: ['p1'] }] },
			{ additionalNodes: [callerNode] }
		)

		expect(calls[0]!.opts.additionalNodes).toEqual([
			{ tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] },
			callerNode
		])
	})
})
