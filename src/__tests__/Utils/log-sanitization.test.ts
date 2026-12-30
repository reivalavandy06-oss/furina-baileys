import { EventEmitter } from 'events'
import { proto } from '../../../WAProto/index.js'
import type { ChatMutation } from '../../Types'
import { processSyncAction } from '../../Utils/chat-utils'
import type { ILogger } from '../../Utils/logger'
import { historyNotificationForLog } from '../../Utils/process-message'

type LogCall = { level: string; obj: unknown; msg?: string }

type LoggedValue = {
	chatLockSettings?: { secretCode?: unknown }
	sharedDeviceSecretAction?: { secret?: unknown }
	hatchCvmSecretAction?: { secret?: unknown }
	wasaRootSecretAction?: { secrets?: { rootSecret?: unknown }[] }
	nctSaltSyncAction?: { salt?: unknown }
}

const makeLogger = () => {
	const calls: LogCall[] = []
	const record = (level: string) => (obj: unknown, msg?: string) => {
		calls.push({ level, obj, msg })
	}
	const logger: ILogger = {
		level: 'trace',
		child: () => logger,
		trace: record('trace'),
		debug: record('debug'),
		info: record('info'),
		warn: record('warn'),
		error: record('error')
	}
	return { logger, calls }
}

const mutation = (value: proto.ISyncActionValue): ChatMutation => ({
	index: ['regular', '123@s.whatsapp.net', 'msg-1', '0'],
	syncAction: { value }
})

const loggedValue = (calls: LogCall[]): LoggedValue => {
	const call = calls.find(entry => entry.level === 'trace')
	const logged = call?.obj as {
		syncAction: { syncAction: { value: LoggedValue } }
	}
	return logged.syncAction.syncAction.value
}

describe('processSyncAction log sanitization', () => {
	it('redacts chat lock secret codes before logging', () => {
		const { logger, calls } = makeLogger()

		processSyncAction(
			mutation({ chatLockSettings: { hideLockedChats: true, secretCode: { transformedData: Buffer.from('lock') } } }),
			new EventEmitter() as never,
			{ id: 'me@s.whatsapp.net' },
			undefined,
			logger
		)

		expect(loggedValue(calls).chatLockSettings?.secretCode).toBe('[redacted]')
	})

	it('redacts device and account secrets before logging', () => {
		const { logger, calls } = makeLogger()

		processSyncAction(
			mutation({
				sharedDeviceSecretAction: { secret: Buffer.from('shared-secret') },
				hatchCvmSecretAction: { secret: Buffer.from('hatch-secret') },
				wasaRootSecretAction: { secrets: [{ rootSecret: Buffer.from('root-secret') }] },
				nctSaltSyncAction: { salt: Buffer.from('salt-value') }
			}),
			new EventEmitter() as never,
			{ id: 'me@s.whatsapp.net' },
			undefined,
			logger
		)

		const value = loggedValue(calls)
		expect(value.sharedDeviceSecretAction?.secret).toBe('[redacted]')
		expect(value.hatchCvmSecretAction?.secret).toBe('[redacted]')
		expect(value.wasaRootSecretAction?.secrets?.[0]?.rootSecret).toBe('[redacted]')
		expect(value.nctSaltSyncAction?.salt).toBe('[redacted]')
		expect(calls.some(call => call.level === 'debug' && call.msg === 'unprocessable update')).toBe(false)
	})

	it('still reports unknown non-secret actions as unprocessable', () => {
		const { logger, calls } = makeLogger()

		processSyncAction(
			mutation({}),
			new EventEmitter() as never,
			{ id: 'me@s.whatsapp.net' },
			undefined,
			logger
		)

		expect(calls.some(call => call.level === 'debug' && call.msg === 'unprocessable update')).toBe(true)
	})
})

describe('historyNotificationForLog', () => {
	it('keeps only the chunk metadata and drops the media key and inline payload', () => {
		const loggable = historyNotificationForLog({
			syncType: proto.HistorySync.HistorySyncType.RECENT,
			chunkOrder: 3,
			progress: 50,
			fileLength: 1024,
			peerDataRequestSessionId: 'session-1',
			mediaKey: Buffer.from('media-key-secret'),
			directPath: '/direct/path/secret',
			initialHistBootstrapInlinePayload: Buffer.from('inline-chunk')
		})

		expect(loggable).toEqual({
			syncType: proto.HistorySync.HistorySyncType.RECENT,
			chunkOrder: 3,
			progress: 50,
			fileLength: 1024,
			peerDataRequestSessionId: 'session-1'
		})
		expect(Object.keys(loggable).sort()).toEqual([
			'chunkOrder',
			'fileLength',
			'peerDataRequestSessionId',
			'progress',
			'syncType'
		])
	})
})
