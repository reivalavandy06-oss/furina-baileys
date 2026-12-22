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
	it('keeps quick_reply on the mixed flow with version 9', () => {
		const nodes = buildButtonNodes([button('quick_reply')], DM_JID)

		expect(bizNode(nodes).attrs).toEqual({})
		expect(interactiveNode(nodes).attrs).toEqual({ type: 'native_flow', v: '1' })
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it.each(['cta_url', 'cta_call', 'cta_copy'])('uses the mixed flow with version 9 for single %s', name => {
		const nodes = buildButtonNodes([button(name)], DM_JID)

		expect(bizNode(nodes).attrs).toEqual({})
		expect(interactiveNode(nodes).attrs).toEqual({ type: 'native_flow', v: '1' })
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('falls back to mixed for an unknown first button', () => {
		const flow = nativeFlowNode(buildButtonNodes([button('foo')], DM_JID))

		expect(flow.attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('uses mixed when quick_reply is combined with a CTA flow', () => {
		const flow = nativeFlowNode(buildButtonNodes([button('quick_reply'), button('cta_url')], DM_JID))

		expect(flow.attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('uses mixed for a set of CTA flows', () => {
		const flow = nativeFlowNode(buildButtonNodes([button('cta_url'), button('cta_call')], DM_JID))

		expect(flow.attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('falls back to mixed when there are more than three CTA flows', () => {
		const buttons = Array.from({ length: 4 }, () => button('cta_url'))
		const flow = nativeFlowNode(buildButtonNodes(buttons, DM_JID))

		expect(flow.attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('uses mixed for single_select', () => {
		const flow = nativeFlowNode(buildButtonNodes([button('single_select')], DM_JID))

		expect(flow.attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('uses mixed for an empty button list without a bot node', () => {
		const nodes = buildButtonNodes([], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz'])
		expect(bizNode(nodes).attrs).toEqual({})
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '9', name: 'mixed' })
	})

	it('adds only the biz node for a group JID', () => {
		const nodes = buildButtonNodes([button('quick_reply')], GROUP_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz'])
	})

	it('adds only the biz node for a DM JID on the general path', () => {
		const nodes = buildButtonNodes([button('quick_reply')], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz'])
		expect(nodes.find(n => n.tag === 'bot')).toBeUndefined()
	})

	it('keeps the review_and_pay branch unchanged including the DM bot node', () => {
		const nodes = buildButtonNodes([button('review_and_pay')], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz', 'bot'])
		expect(bizNode(nodes).attrs).toEqual({ native_flow_name: 'order_details' })
		expect(interactiveNode(nodes).attrs).toEqual({ type: 'native_flow', v: '1' })
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '2', name: 'review_and_pay' })
	})

	it('keeps the SPECIAL_V2 branch unchanged including the DM bot node', () => {
		const nodes = buildButtonNodes([button('cta_catalog')], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz', 'bot'])
		expect(bizNode(nodes).attrs).toEqual({})
		expect(nativeFlowNode(nodes).attrs).toEqual({ v: '2', name: 'cta_catalog' })
	})

	it('keeps the payment_info branch unchanged including the DM bot node', () => {
		const nodes = buildButtonNodes([button('payment_info')], DM_JID)

		expect(nodes.map(n => n.tag)).toEqual(['biz', 'bot'])
		expect(bizNode(nodes).attrs).toEqual({})
		expect(nativeFlowNode(nodes).attrs).toEqual({ name: 'payment_info' })
	})
})
