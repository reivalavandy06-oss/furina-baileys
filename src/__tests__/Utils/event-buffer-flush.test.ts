import { jest } from '@jest/globals'
import { type BaileysEventMap, type WAMessage } from '../../Types'
import { makeEventBuffer } from '../../Utils/event-buffer'
import type { ILogger } from '../../Utils/logger'

const makeTestLogger = (): ILogger =>
	({
		level: 'silent',
		child: () => makeTestLogger(),
		trace: () => {},
		debug: () => {},
		info: () => {},
		warn: () => {},
		error: () => {},
		fatal: () => {}
	}) as unknown as ILogger

const CHAT = '123@s.whatsapp.net'
const msg = (id: string): WAMessage => ({
	key: { remoteJid: CHAT, id, fromMe: false },
	message: { conversation: 'hi' },
	messageTimestamp: 1
})

const receiptFor = (id: string) => ({
	key: { remoteJid: CHAT, id, fromMe: false },
	receipt: { userJid: CHAT, readTimestamp: 5 }
})

describe('event-buffer flush and ordering', () => {
	it('flushes buffered messages.upsert of another type before emitting the new type', () => {
		const ev = makeEventBuffer(makeTestLogger())
		const received: { type: string; ids: string[] }[] = []
		ev.on('messages.upsert', data => received.push({ type: data.type, ids: data.messages.map(m => m.key.id!) }))

		ev.buffer()
		ev.emit('messages.upsert', { messages: [msg('N1')], type: 'notify' })
		ev.emit('messages.upsert', { messages: [msg('A1')], type: 'append' })

		// type mismatch flushes the buffered notify first, the append stays buffered
		expect(received).toEqual([{ type: 'notify', ids: ['N1'] }])

		ev.flush()
		expect(received).toEqual([
			{ type: 'notify', ids: ['N1'] },
			{ type: 'append', ids: ['A1'] }
		])
	})

	it('attaches a buffered receipt to the buffered upsert with the same key', () => {
		const ev = makeEventBuffer(makeTestLogger())
		const received: WAMessage[] = []
		ev.on('messages.upsert', data => received.push(...data.messages))

		ev.buffer()
		ev.emit('messages.upsert', { messages: [msg('M1')], type: 'notify' })
		ev.emit('message-receipt.update', [receiptFor('M1')])
		ev.flush()

		expect(received).toHaveLength(1)
		expect(received[0]!.userReceipt).toEqual([receiptFor('M1').receipt])
	})

	it('emits a standalone receipt in the same flush when there is no buffered upsert', () => {
		const ev = makeEventBuffer(makeTestLogger())
		const receipts: BaileysEventMap['message-receipt.update'][] = []
		ev.on('message-receipt.update', data => receipts.push(data))

		ev.buffer()
		ev.emit('message-receipt.update', [receiptFor('M2')])
		expect(receipts).toHaveLength(0)

		ev.flush()
		expect(receipts).toEqual([[receiptFor('M2')]])
	})

	it('flush returns true only when a buffer was active', () => {
		const ev = makeEventBuffer(makeTestLogger())
		expect(ev.flush()).toBe(false)

		ev.buffer()
		ev.emit('chats.update', [{ id: CHAT, pinned: 1 }])
		expect(ev.flush()).toBe(true)
		expect(ev.flush()).toBe(false)
		expect(ev.isBuffering()).toBe(false)
	})

	it('auto-flushes after the 30 second buffer timeout', async () => {
		jest.useFakeTimers()
		try {
			const ev = makeEventBuffer(makeTestLogger())
			const updates: BaileysEventMap['chats.update'][] = []
			ev.on('chats.update', data => updates.push(data))

			ev.buffer()
			ev.emit('chats.update', [{ id: CHAT, pinned: 1 }])
			expect(updates).toHaveLength(0)

			await jest.advanceTimersByTimeAsync(29_999)
			expect(updates).toHaveLength(0)
			await jest.advanceTimersByTimeAsync(1)

			expect(updates).toEqual([[{ id: CHAT, pinned: 1 }]])
			expect(ev.isBuffering()).toBe(false)
		} finally {
			jest.useRealTimers()
		}
	})

	it('destroy cancels the buffer timeout and drops buffered events', async () => {
		jest.useFakeTimers()
		try {
			const ev = makeEventBuffer(makeTestLogger())
			const updates: BaileysEventMap['chats.update'][] = []
			ev.on('chats.update', data => updates.push(data))

			ev.buffer()
			ev.emit('chats.update', [{ id: CHAT, pinned: 1 }])
			ev.destroy()
			await jest.advanceTimersByTimeAsync(60_000)

			expect(updates).toHaveLength(0)
			expect(ev.isBuffering()).toBe(false)
		} finally {
			jest.useRealTimers()
		}
	})
})
