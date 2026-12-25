import { jest } from '@jest/globals'
import { fetchLatestBaileysVersion, fetchLatestWaWebVersion } from '../../Utils/generics'

describe('version fetch timeout', () => {
	afterEach(() => {
		jest.restoreAllMocks()
	})

	it('attaches a default AbortSignal timeout to WA Web version fetch and respects a caller signal', async () => {
		const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('var x = {"client_revision": 12345}', { status: 200 })
		)
		await fetchLatestWaWebVersion()

		let init = fetchMock.mock.calls[0]![1] as RequestInit
		expect(init.signal).toBeInstanceOf(AbortSignal)

		const controller = new AbortController()
		fetchMock.mockClear()
		await fetchLatestWaWebVersion({ signal: controller.signal })
		init = fetchMock.mock.calls[0]![1] as RequestInit
		expect(init.signal).toBe(controller.signal)
	})

	it('attaches a default AbortSignal timeout to Baileys version fetch', async () => {
		const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('x\nx\nx\nx\nx\nx\nconst version = [2, 3000, 1234567891]\n', { status: 200 })
		)
		await fetchLatestBaileysVersion()
		const init = fetchMock.mock.calls[0]![1] as RequestInit
		expect(init.signal).toBeInstanceOf(AbortSignal)
	})
})
