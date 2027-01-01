import type { BinaryNode } from '../../WABinary'
import { isSessionUnusable } from '../../Utils/unusable-session'

const retryNode = (attrs: Record<string, string>): BinaryNode => ({ tag: 'retry', attrs })

describe('isSessionUnusable', () => {
	const chat = '222222222222222@lid'

	it('treats session="new" as unusable', () => {
		expect(isSessionUnusable(chat, retryNode({ session: 'new' }))).toBe(true)
	})

	it.each(['1', '4', '7', '8'])('treats retry error %s as a session the device cannot use', error => {
		expect(isSessionUnusable(chat, retryNode({ error }))).toBe(true)
	})

	it.each([undefined, '0', '2', '5', '10'])('does not treat retry error %s as unusable', error => {
		const attrs: Record<string, string> = error === undefined ? {} : { error }
		expect(isSessionUnusable(chat, retryNode(attrs))).toBe(false)
	})

	it('ignores an error code in a group chat, where it may be about the sender key', () => {
		expect(isSessionUnusable('123456789-1234567890@g.us', retryNode({ error: '7' }))).toBe(false)
		expect(isSessionUnusable('123456789-1234567890@g.us', retryNode({ session: 'new' }))).toBe(true)
	})

	it('ignores status broadcasts', () => {
		expect(isSessionUnusable('status@broadcast', retryNode({ error: '7' }))).toBe(false)
		expect(isSessionUnusable('status@broadcast', retryNode({ session: 'new' }))).toBe(false)
	})
})
