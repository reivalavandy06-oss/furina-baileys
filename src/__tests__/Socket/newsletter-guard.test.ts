import { jest } from '@jest/globals'
import { Boom } from '@hapi/boom'

jest.unstable_mockModule('../../Utils/messages-media', () => ({
	generateProfilePicture: jest.fn(async () => ({ img: Buffer.from('') }))
}))

jest.unstable_mockModule('../../Socket/mex', () => ({
	executeWMexQuery: jest.fn(async () => ({ ok: true }))
}))

jest.unstable_mockModule('../../Socket/groups', () => ({
	makeGroupsSocket: () => ({
		query: jest.fn(async () => ({
			tag: 'result',
			attrs: {},
			content: [
				{
					tag: 'result',
					attrs: {},
					content: Buffer.from(JSON.stringify({ data: { xwa2_newsletter_join_v2: { ok: true } } }), 'utf-8')
				}
			]
		})),
		generateMessageTag: () => 'tag',
		ev: { emit: jest.fn() },
		ws: { on: jest.fn() },
		authState: {}
	})
}))

const { makeNewsletterSocket } = await import('../../Socket/newsletter')

describe('newsletterFollow anti-folch guard', () => {
	it('allows follow by default', async () => {
		const sock = makeNewsletterSocket({} as never)
		await expect(sock.newsletterFollow('123@newsletter')).resolves.toBeDefined()
	})

	it('allows follow when guardNewsletterFollow is false', async () => {
		const sock = makeNewsletterSocket({ guardNewsletterFollow: false } as never)
		await expect(sock.newsletterFollow('123@newsletter')).resolves.toBeDefined()
	})

	it('blocks follow when guardNewsletterFollow is true and reports it', async () => {
		const logger = { warn: jest.fn() }
		const blocked = jest.fn()
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: true,
			onBlockedNewsletterFollow: blocked,
			logger
		} as never)

		await expect(sock.newsletterFollow('  123@newsletter  ')).rejects.toMatchObject({
			output: { statusCode: 403 },
			message: '[furina-antifolch] Blocked programmatic newsletterFollow for 123@newsletter'
		})
		expect(blocked).toHaveBeenCalledWith('123@newsletter')
		expect(logger.warn).toHaveBeenCalledWith({ jid: '123@newsletter' }, '[furina-antifolch] Blocked programmatic newsletterFollow')
	})

	it('swallows errors thrown by onBlockedNewsletterFollow', async () => {
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: true,
			onBlockedNewsletterFollow: () => {
				throw new Error('callback boom')
			}
		} as never)

		await expect(sock.newsletterFollow('123@newsletter')).rejects.toBeInstanceOf(Boom)
	})

	it('allows allowlisted JIDs from an array with case/whitespace normalization', async () => {
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: ['  AbC@Newsletter  ']
		} as never)

		await expect(sock.newsletterFollow('  abc@newsletter  ')).resolves.toBeDefined()
		await expect(sock.newsletterFollow('other@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('allows allowlisted JIDs from a Set with case/whitespace normalization', async () => {
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: new Set(['  AbC@Newsletter  '])
		} as never)

		await expect(sock.newsletterFollow('  abc@newsletter  ')).resolves.toBeDefined()
		await expect(sock.newsletterFollow('other@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('allows follow when an async predicate returns true', async () => {
		const guard = jest.fn(async (jid: string) => jid === '123@newsletter')
		const sock = makeNewsletterSocket({ guardNewsletterFollow: guard } as never)

		await expect(sock.newsletterFollow('  123@newsletter  ')).resolves.toBeDefined()
		expect(guard).toHaveBeenCalledWith('123@newsletter')
	})

	it('blocks follow when an async predicate returns false', async () => {
		const blocked = jest.fn()
		const guard = jest.fn(async () => false)
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: guard,
			onBlockedNewsletterFollow: blocked
		} as never)

		await expect(sock.newsletterFollow('123@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
		expect(guard).toHaveBeenCalledWith('123@newsletter')
		expect(blocked).toHaveBeenCalledWith('123@newsletter')
	})

	it('fails closed when a predicate throws', async () => {
		const blocked = jest.fn()
		const guard = jest.fn(async () => {
			throw new Error('guard boom')
		})
		const sock = makeNewsletterSocket({
			guardNewsletterFollow: guard,
			onBlockedNewsletterFollow: blocked
		} as never)

		await expect(sock.newsletterFollow('123@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
		expect(blocked).toHaveBeenCalledWith('123@newsletter')
	})

	it('fails closed when a predicate rejects', async () => {
		const guard = jest.fn(async () => Promise.reject(new Error('guard rejected')))
		const sock = makeNewsletterSocket({ guardNewsletterFollow: guard } as never)

		await expect(sock.newsletterFollow('123@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('remains blocked after runtime mutation of config.guardNewsletterFollow', async () => {
		const config = { guardNewsletterFollow: true } as never
		const sock = makeNewsletterSocket(config)

		;(config as { guardNewsletterFollow: boolean }).guardNewsletterFollow = false

		await expect(sock.newsletterFollow('123@newsletter')).rejects.toMatchObject({ output: { statusCode: 403 } })
	})

	it('throws Boom 400 for an empty or invalid JID', async () => {
		const sock = makeNewsletterSocket({ guardNewsletterFollow: true } as never)

		await expect(sock.newsletterFollow('   ')).rejects.toMatchObject({ output: { statusCode: 400 } })
		await expect(sock.newsletterFollow(123 as never)).rejects.toMatchObject({ output: { statusCode: 400 } })
	})
})
