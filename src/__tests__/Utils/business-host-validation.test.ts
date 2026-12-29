import { isWhatsAppHostedUrl, uploadingNecessaryImages } from '../../Utils/business'

describe('isWhatsAppHostedUrl', () => {
	it.each([
		'https://mmg.whatsapp.net/v/t62/existing',
		'https://whatsapp.net/v/t62/existing',
		'https://MMG.WHATSAPP.NET/v/t62/existing'
	])('accepts hosted HTTPS URL %s', url => {
		expect(isWhatsAppHostedUrl(url)).toBe(true)
	})

	it.each([
		'https://evil.com/x.whatsapp.net',
		'https://mmg.whatsapp.net.evil.com/x',
		'https://evilwhatsapp.net/x',
		'http://mmg.whatsapp.net/x',
		'not-a-url'
	])('rejects spoofed/non-HTTPS/malformed URL %s', url => {
		expect(isWhatsAppHostedUrl(url)).toBe(false)
	})
})

describe('uploadingNecessaryImages with hosted URL', () => {
	it('returns an already-hosted URL without calling the uploader', async () => {
		const calls: unknown[][] = []
		const uploader = (async (...args: unknown[]) => {
			calls.push(args)
			return { directPath: '/v/t62/should-not-run' }
		}) as never

		const result = await uploadingNecessaryImages(
			[{ url: 'https://mmg.whatsapp.net/v/t62/existing' }],
			uploader
		)

		expect(result).toEqual([{ url: 'https://mmg.whatsapp.net/v/t62/existing' }])
		expect(calls).toHaveLength(0)
	})
})
