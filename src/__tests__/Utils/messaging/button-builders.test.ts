import { buildButtonNodes } from '../../../Utils/messaging/button-builders'
import type { NativeButton } from '../../../Utils/messaging/types'
import type { BinaryNode } from '../../../WABinary/types'

const DM_JID = '6281234567890@s.whatsapp.net'
const GROUP_JID = '120363000000000000@g.us'

const button = (name: string): NativeButton => ({ name, buttonParamsJson: '{}' })

const bizNode = (nodes: BinaryNode[]): BinaryNode => {
	const node = nodes.find(n => n.tag === 'biz')
	if (!node) throw new Error('biz node missing')
	return node
}

const interactiveNode = (nodes: BinaryNode[]): BinaryNode => {
	const content = bizNode(nodes).content
	if (!Array.isArray(content)) throw new Error('biz content missing')
	const node = content.find(n => n.tag === 'interactive')
	if (!node) throw new Error('interactive node missing')
	return node
}

const nativeFlowNode = (nodes: BinaryNode[]): BinaryNode => {
	const content = interactiveNode(nodes).content
	if (!Array.isArray(content)) throw new Error('interactive content missing')
	const node = content.find(n => n.tag === 'native_flow')
	if (!node) throw new Error('native_flow node missing')
	return node
}

describe('buildButtonNodes native flow names', () => {
	it.each(['quick_reply', 'cta_url', 'cta_call', 'cta_copy'])(
		'derives %s from the first button without the legacy v attribute',
		name => {
			const nodes = buildButtonNodes([button(name)], DM_JID)
			const flow = nativeFlowNode(nodes)

			expect(bizNode(nodes).attrs).toEqual({})
			expect(flow.attrs.name).toBe(name)
			expect(flow.attrs.v).toBeUndefined()
		}
	)

	it('falls back to mixed for an unknown first button', () => {
		const flow = nativeFlowNode(buildButtonNodes([button('foo')], DM_JID))

		expect(flow.attrs).toEqual({ name: 'mixed' })
		expect(flow.attrs.v).toBeUndefined()
	})

	it('adds only the biz node for a group JID', () => {
		const nodes = buildButtonNodes([button('quick_reply')], GROUP_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz'])
	})

	it('adds the biz and bot nodes for a DM JID', () => {
		const nodes = buildButtonNodes([button('quick_reply')], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz', 'bot'])
		expect(nodes.find(n => n.tag === 'bot')).toEqual({ tag: 'bot', attrs: { biz_bot: '1' } })
	})

	it('keeps the review_and_pay branch unchanged', () => {
		const nodes = buildButtonNodes([button('review_and_pay')], DM_JID)

		expect(bizNode(nodes).attrs).toEqual({ native_flow_name: 'order_details' })
		expect(interactiveNode(nodes).attrs).toEqual({ type: 'native_flow', v: '1' })
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '2', name: 'review_and_pay' })
	})

	it('keeps the SPECIAL_V2 branch unchanged', () => {
		const nodes = buildButtonNodes([button('cta_catalog')], DM_JID)

		expect(bizNode(nodes).attrs).toEqual({})
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '2', name: 'cta_catalog' })
	})
})
