import { jest } from '@jest/globals'
import P from 'pino'
import { MessageRetryManager, RetryReason } from '../../Utils/message-retry-manager'

const createManager = (maxMsgRetryCount = 3) => new MessageRetryManager(P({ level: 'silent' }), maxMsgRetryCount)

describe('MessageRetryManager retry counter', () => {
	it('markRetryFailed keeps the counter so a redelivery does not start over', () => {
		const manager = createManager(5)
		expect(manager.incrementRetryCount('MSG_A')).toBe(1)
		expect(manager.incrementRetryCount('MSG_A')).toBe(2)

		manager.markRetryFailed('MSG_A')

		expect(manager.getRetryCount('MSG_A')).toBe(2)
		expect(manager.incrementRetryCount('MSG_A')).toBe(3)
	})

	it('markRetrySuccess clears the counter', () => {
		const manager = createManager(5)
		manager.incrementRetryCount('MSG_A')
		manager.incrementRetryCount('MSG_A')

		manager.markRetrySuccess('MSG_A')

		expect(manager.getRetryCount('MSG_A')).toBe(0)
	})

	it('keeps the cached recent message on success so other devices can retry, and drops it on failure', () => {
		const manager = createManager(3)
		const message = { conversation: 'hello' }

		manager.addRecentMessage('123@s.whatsapp.net', 'MSG_OK', message)
		expect(manager.getRecentMessage('123@s.whatsapp.net', 'MSG_OK')).toBeDefined()
		manager.markRetrySuccess('MSG_OK')
		expect(manager.getRecentMessage('123@s.whatsapp.net', 'MSG_OK')?.message).toEqual(message)

		manager.addRecentMessage('123@s.whatsapp.net', 'MSG_FAIL', message)
		expect(manager.getRecentMessage('123@s.whatsapp.net', 'MSG_FAIL')).toBeDefined()
		manager.markRetryFailed('MSG_FAIL')
		expect(manager.getRecentMessage('123@s.whatsapp.net', 'MSG_FAIL')).toBeUndefined()
	})

	it('reports when the retry budget is exhausted', () => {
		const manager = createManager(2)
		expect(manager.hasExceededMaxRetries('MSG_A')).toBe(false)
		manager.incrementRetryCount('MSG_A')
		expect(manager.hasExceededMaxRetries('MSG_A')).toBe(false)
		manager.incrementRetryCount('MSG_A')
		expect(manager.hasExceededMaxRetries('MSG_A')).toBe(true)
	})

	it('restoreRetryCount never lowers the in-memory counter', () => {
		const manager = createManager(5)
		manager.incrementRetryCount('MSG_A')
		manager.incrementRetryCount('MSG_A')

		manager.restoreRetryCount('MSG_A', 1)
		expect(manager.getRetryCount('MSG_A')).toBe(2)

		manager.restoreRetryCount('MSG_A', 4)
		expect(manager.getRetryCount('MSG_A')).toBe(4)
	})
})

describe('MessageRetryManager markRetryFailed cancels scheduled phone requests', () => {
	beforeEach(() => {
		jest.useFakeTimers()
	})

	afterEach(() => {
		jest.useRealTimers()
	})

	it('does not fire a scheduled phone request after the retry is marked failed', async () => {
		const manager = createManager(3)
		const callback = jest.fn()
		manager.schedulePhoneRequest('MSG_A', callback, 100)

		manager.markRetryFailed('MSG_A')
		await jest.advanceTimersByTimeAsync(500)

		expect(callback).not.toHaveBeenCalled()
	})

	it('cancels a previous phone request when a new one is scheduled', async () => {
		const manager = createManager(3)
		const first = jest.fn()
		const second = jest.fn()
		manager.schedulePhoneRequest('MSG_A', first, 100)
		manager.schedulePhoneRequest('MSG_A', second, 100)
		await jest.advanceTimersByTimeAsync(500)

		expect(first).not.toHaveBeenCalled()
		expect(second).toHaveBeenCalledTimes(1)
	})
})

describe('MessageRetryManager shouldRecreateSession', () => {
	it.each([RetryReason.SignalErrorInvalidMessage, RetryReason.SignalErrorBadMac])(
		'forces recreation immediately on MAC error code %i even when a session exists',
		errorCode => {
			const manager = createManager(3)
			// first call within the hour would normally suppress recreation
			expect(manager.shouldRecreateSession('123@s.whatsapp.net', true).recreate).toBe(true)
			expect(manager.shouldRecreateSession('123@s.whatsapp.net', true).recreate).toBe(false)

			const result = manager.shouldRecreateSession('123@s.whatsapp.net', true, errorCode)
			expect(result.recreate).toBe(true)
			expect(result.reason).toContain('MAC error')
		}
	)

	it('recreates when there is no session at all', () => {
		const manager = createManager(3)
		const result = manager.shouldRecreateSession('123@s.whatsapp.net', false)
		expect(result.recreate).toBe(true)
	})

	it('does not recreate within the hour for a non-MAC retry when a session exists', () => {
		const manager = createManager(3)
		manager.shouldRecreateSession('123@s.whatsapp.net', true)
		const result = manager.shouldRecreateSession('123@s.whatsapp.net', true, RetryReason.SignalErrorNoSession)
		expect(result.recreate).toBe(false)
	})

	it('rate-limits repeated MAC-driven recreations within the cooldown window', () => {
		jest.useFakeTimers()
		try {
			const manager = createManager(3)
			expect(manager.shouldRecreateSession('123@s.whatsapp.net', true, RetryReason.SignalErrorBadMac).recreate).toBe(
				true
			)

			const second = manager.shouldRecreateSession('123@s.whatsapp.net', true, RetryReason.SignalErrorBadMac)
			expect(second.recreate).toBe(false)
			expect(second.reason).toContain('cooldown')

			jest.advanceTimersByTime(5 * 60 * 1000 + 1)
			expect(manager.shouldRecreateSession('123@s.whatsapp.net', true, RetryReason.SignalErrorBadMac).recreate).toBe(
				true
			)
		} finally {
			jest.useRealTimers()
		}
	})
})

describe('MessageRetryManager parseRetryErrorCode', () => {
	it('parses known codes and treats unknown numeric codes as UnknownError', () => {
		const manager = createManager(3)
		expect(manager.parseRetryErrorCode('4')).toBe(RetryReason.SignalErrorInvalidMessage)
		expect(manager.parseRetryErrorCode('7')).toBe(RetryReason.SignalErrorBadMac)
		expect(manager.parseRetryErrorCode('99')).toBe(RetryReason.UnknownError)
		expect(manager.parseRetryErrorCode(undefined)).toBeUndefined()
		expect(manager.parseRetryErrorCode('')).toBeUndefined()
		expect(manager.parseRetryErrorCode('abc')).toBeUndefined()
	})
})
