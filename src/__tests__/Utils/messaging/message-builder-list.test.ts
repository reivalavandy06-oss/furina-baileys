import { jest } from '@jest/globals'
import { MessageBuilder } from '../../../Utils/messaging/message-builder'

const listButton = {
	type: 'list' as const,
	title: 'Buka menu',
	sections: [{ title: 'Panas', rows: [{ id: 'tea', title: 'Teh' }] }]
}

describe('MessageBuilder list button deprecation', () => {
	let warn: jest.SpiedFunction<typeof console.warn>

	beforeEach(() => {
		warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
	})

	afterEach(() => {
		warn.mockRestore()
	})

	it('warns that list is deprecated and points to sendList', () => {
		new MessageBuilder().addButton(listButton)

		expect(warn).toHaveBeenCalledTimes(1)
		const message = String(warn.mock.calls[0]?.[0] ?? '')
		expect(message).toContain('deprecated')
		expect(message).toContain('sendList()')
	})

	it('keeps the legacy single_select build behavior after warning', () => {
		const builder = new MessageBuilder().setText('Menu').addButton(listButton)
		const { content, requiresRelay } = builder.build()
		const interactive = (content as any).interactiveMessage

		expect(requiresRelay).toBe(true)
		expect(interactive.nativeFlowMessage.buttons[0].name).toBe('single_select')
	})

	it('does not warn for non-list buttons', () => {
		new MessageBuilder().addButton({ type: 'reply', id: 'yes', text: 'Yes' })

		expect(warn).not.toHaveBeenCalled()
	})

	it('warns when a carousel card contains a list button', () => {
		new MessageBuilder().addCard({
			header: { image: Buffer.from('img') },
			body: 'Kartu',
			buttons: [listButton]
		})

		expect(warn).toHaveBeenCalledTimes(1)
		expect(String(warn.mock.calls[0]?.[0] ?? '')).toContain('sendList()')
	})
})
