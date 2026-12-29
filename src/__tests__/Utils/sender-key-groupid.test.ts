import { jest } from '@jest/globals'
import { isValidSenderKeyGroupId, makeLibSignalRepository } from '../../Signal/libsignal'
import type { SignalAuthState } from '../../Types'
import { safeAuthFileName } from '../../Utils/auth/file-io'
import type { ILogger } from '../../Utils/logger'

const createSilentLogger = (): ILogger => {
	const logger: ILogger = {
		level: 'silent',
		child: () => logger,
		trace: () => {},
		debug: () => {},
		info: () => {},
		warn: () => {},
		error: () => {}
	}
	return logger
}

describe('isValidSenderKeyGroupId', () => {
	it.each(['123@g.us', '123-456@g.us', '120363000000000000@g.us', 'status@broadcast', '12345@broadcast'])(
		'accepts valid group/broadcast JID %s',
		groupId => {
			expect(isValidSenderKeyGroupId(groupId)).toBe(true)
		}
	)

	it.each([
		'..\\..\\x@g.us',
		'../x@g.us',
		'a@g.us',
		'@g.us',
		'123@lid',
		'123',
		'123@g.us\0',
		'123@g.us\n',
		':7@g.us',
		undefined,
		null,
		123
	])('rejects invalid group ID %p', groupId => {
		expect(isValidSenderKeyGroupId(groupId)).toBe(false)
	})
})

describe('safeAuthFileName', () => {
	it('removes path separators and dot segments', () => {
		const backslash = safeAuthFileName('a\\b')
		const slash = safeAuthFileName('a/b')
		const dotdot = safeAuthFileName('..')
		const dot = safeAuthFileName('.')

		expect(backslash).not.toContain('\\')
		expect(slash).not.toContain('/')
		for (const value of [dotdot, dot]) {
			expect(value).not.toBe('..')
			expect(value).not.toBe('.')
			expect(value.split(/[\\/]/).every(segment => segment !== '.' && segment !== '..')).toBe(true)
		}
	})
})

describe('processSenderKeyDistributionMessage group validation', () => {
	const createRepository = () => {
		const keys = {
			get: jest.fn(async () => ({})),
			set: jest.fn(async () => undefined),
			isInTransaction: jest.fn(() => false),
			transaction: jest.fn(async (exec: () => Promise<unknown>) => exec())
		}
		const repository = makeLibSignalRepository({ creds: {}, keys } as unknown as SignalAuthState, createSilentLogger())
		return { repository, keys }
	}

	it.each(['../x@g.us', '..\\..\\x@g.us', 'a@g.us', '123@lid', '123@g.us\n'])(
		'rejects invalid groupId %p before touching the auth store',
		async groupId => {
			const { repository, keys } = createRepository()
			let thrown: unknown
			try {
				await repository.processSenderKeyDistributionMessage({
					item: {
						groupId,
						axolotlSenderKeyDistributionMessage: new Uint8Array()
					},
					authorJid: '123@s.whatsapp.net'
				})
			} catch (error) {
				thrown = error
			}

			expect(thrown).toBeInstanceOf(Error)
			expect((thrown as Error).message).toBe('Invalid group ID in sender key distribution message')
			expect(keys.get).not.toHaveBeenCalled()
			expect(keys.set).not.toHaveBeenCalled()
			expect(keys.transaction).not.toHaveBeenCalled()
		}
	)
})
