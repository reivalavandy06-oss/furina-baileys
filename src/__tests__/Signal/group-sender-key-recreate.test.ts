import { makeLibSignalRepository } from '../../Signal/libsignal'
import type { SignalAuthState } from '../../Types'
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

const GROUP = '120363000000000000@g.us'
const ME = '1234567890@lid'

const createRepository = () => {
	const values = new Map<string, unknown>()
	const keys = {
		get: async (type: string, ids: string[]) => {
			const out: Record<string, unknown> = {}
			for (const id of ids) {
				const value = values.get(`${type}/${id}`)
				if (value !== undefined) out[id] = value
			}

			return out
		},
		set: async (data: Record<string, Record<string, unknown>>) => {
			for (const [type, entries] of Object.entries(data)) {
				for (const [id, value] of Object.entries(entries)) {
					if (value === null || value === undefined) values.delete(`${type}/${id}`)
					else values.set(`${type}/${id}`, value)
				}
			}
		},
		isInTransaction: () => false,
		transaction: async (work: () => Promise<unknown>) => work()
	}

	const repository = makeLibSignalRepository({ creds: {}, keys } as unknown as SignalAuthState, createSilentLogger())
	return { repository, values }
}

describe('group sender key recreation', () => {
	it('clears stale holders so every device receives the sender key again', async () => {
		const { repository, values } = createRepository()
		const data = Buffer.from([1, 2, 3])

		const first = await repository.encryptGroupMessage({ group: GROUP, meId: ME, data })
		expect(first.senderKeyRecreated).toBeUndefined()

		const senderKeyRow = [...values.keys()].find(key => key.startsWith('sender-key/'))
		expect(senderKeyRow).toBeDefined()

		const holders = { '222222222222222@lid': true }
		values.set(`sender-key-memory/${GROUP}`, holders)
		values.delete(senderKeyRow!)

		const second = await repository.encryptGroupMessage({ group: GROUP, meId: ME, data })
		expect(second.senderKeyRecreated).toBe(true)
		expect(values.get(`sender-key-memory/${GROUP}`)).toBeUndefined()
		expect([...values.keys()].some(key => key.startsWith('sender-key/'))).toBe(true)

		values.set(`sender-key-memory/${GROUP}`, holders)
		const third = await repository.encryptGroupMessage({ group: GROUP, meId: ME, data })
		expect(third.senderKeyRecreated).toBeUndefined()
		expect(values.get(`sender-key-memory/${GROUP}`)).toEqual(holders)
	})

	it('clears stale holders when the key is recreated for a retry SKDM', async () => {
		const { repository, values } = createRepository()
		await repository.encryptGroupMessage({ group: GROUP, meId: ME, data: Buffer.from([1]) })

		const senderKeyRow = [...values.keys()].find(key => key.startsWith('sender-key/'))!
		values.set(`sender-key-memory/${GROUP}`, { '222222222222222@lid': true })
		values.delete(senderKeyRow)

		await repository.getSenderKeyDistributionMessage({ group: GROUP, meId: ME })
		expect(values.get(`sender-key-memory/${GROUP}`)).toBeUndefined()
		expect([...values.keys()].some(key => key.startsWith('sender-key/'))).toBe(true)
	})

	it('does not touch broadcasts', async () => {
		const { repository, values } = createRepository()
		const status = 'status@broadcast'
		await repository.encryptGroupMessage({ group: status, meId: ME, data: Buffer.from([1]) })

		const senderKeyRow = [...values.keys()].find(key => key.startsWith('sender-key/'))!
		values.set(`sender-key-memory/${status}`, { '222222222222222@lid': true })
		values.delete(senderKeyRow)

		const result = await repository.encryptGroupMessage({ group: status, meId: ME, data: Buffer.from([2]) })
		expect(result.senderKeyRecreated).toBeUndefined()
		expect(values.get(`sender-key-memory/${status}`)).toEqual({ '222222222222222@lid': true })
	})
})
