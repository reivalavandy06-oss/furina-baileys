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

describe('sendProductList headerImage', () => {
	it('omits headerImage when the caller does not pass one', async () => {
		const { sock, calls } = setup()

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: ['p1', 'p2'] }]
		})

		expect(calls[0]!.content.listMessage.productListInfo).not.toHaveProperty('headerImage')
	})

	it('defaults headerImage.productId to the first product and keeps thumbnail bytes', async () => {
		const { sock, calls } = setup()
		const thumb = Buffer.from([1, 2, 3, 4])

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: ['p1', 'p2'] }],
			headerImage: { jpegThumbnail: thumb }
		})

		const header = calls[0]!.content.listMessage.productListInfo.headerImage
		expect(header.productId).toBe('p1')
		expect(header.jpegThumbnail).toBeInstanceOf(Uint8Array)
		expect(Array.from(header.jpegThumbnail)).toEqual([1, 2, 3, 4])
	})

	it('uses an explicit productId and accepts a Uint8Array thumbnail', async () => {
		const { sock, calls } = setup()
		const thumb = new Uint8Array([9, 8, 7])

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: ['p1', 'p2'] }],
			headerImage: { productId: 'p2', jpegThumbnail: thumb }
		})

		const header = calls[0]!.content.listMessage.productListInfo.headerImage
		expect(header.productId).toBe('p2')
		expect(Array.from(header.jpegThumbnail)).toEqual([9, 8, 7])
	})

	it('keeps headerImage.productId undefined when there is no product id at all', async () => {
		const { sock, calls } = setup()

		await sendProductList(sock, JID, {
			title: 'Katalog',
			sections: [{ title: 'Sepatu', productIds: [] }],
			headerImage: {}
		})

		const header = calls[0]!.content.listMessage.productListInfo.headerImage
		expect(header.productId).toBeUndefined()
		expect(header.jpegThumbnail).toBeUndefined()
	})
})
