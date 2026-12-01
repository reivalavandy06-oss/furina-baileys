import { mkdir, stat, unlink } from 'fs/promises'
import { join } from 'path'
import { proto } from '../../WAProto/index.js'
import type { AuthenticationCreds, AuthenticationState, SignalDataTypeMap } from '../Types'
import { initAuthCreds } from './auth-utils'
import { BufferJSON } from './generics'
import {
	atomicWriteFile,
	CREDS_FILE,
	readCredsFile,
	readDecodedRecord,
	sweepTempFiles,
	pruneQuarantineFiles,
	acquireSessionLock,
	releaseSessionLock,
	withFileLock,
	writeCredsFile,
	type FileAuthOptions
} from './auth/file-io'
import { missingFileOnly, parseAuthRecord } from './auth/read-validation'

export type { FileAuthOptions }

/**
 * stores the full authentication state in a single folder.
 * Far more efficient than singlefileauthstate
 *
 * Every write is atomic (tmp + fsync + rename), `creds.json` keeps a validated
 * `creds.json.bak`, and a corrupt `creds.json` is restored from it instead of being
 * replaced by fresh credentials. Per-file locks are reference counted.
 *
 * Keep the folder on the device's internal storage (for Termux: under $HOME, not /sdcard).
 * */
export const useMultiFileAuthState = async (
	folder: string,
	options: FileAuthOptions = {}
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> => {
	const fixFileName = (file: string) => file.replace(/\//g, '__').replace(/:/g, '-')
	const pathOf = (file: string) => join(folder, fixFileName(file))
	const durableKeys = options.fsyncKeys !== false

	const writeKey = (data: unknown, file: string) => {
		const filePath = pathOf(file)
		return withFileLock(filePath, () =>
			atomicWriteFile(filePath, JSON.stringify(data, BufferJSON.replacer), durableKeys)
		)
	}

	const readKey = <T extends keyof SignalDataTypeMap>(type: T, file: string) =>
		readDecodedRecord(
			pathOf(file),
			file,
			raw => {
				const value = parseAuthRecord(raw)
				if (type === 'app-state-sync-key' && value) {
					return proto.Message.AppStateSyncKeyData.fromObject(value)
				}

				return value
			},
			options
		)

	const removeKey = async (file: string) => {
		const filePath = pathOf(file)
		await withFileLock(filePath, async () => {
			try {
				await unlink(filePath)
			} catch (error) {
				if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
			}
		})
	}

	const folderInfo = await stat(folder).catch(missingFileOnly)
	if (folderInfo) {
		if (!folderInfo.isDirectory()) {
			throw new Error(
				`found something that is not a directory at ${folder}, either delete it or specify a different location`
			)
		}
	} else {
		await mkdir(folder, { recursive: true })
	}

	await sweepTempFiles(folder)
	await pruneQuarantineFiles(folder, options.maxQuarantineFiles)
	if (options.lockSession) await acquireSessionLock(folder)

	try {
		// A missing file is a new session. A corrupt one is restored from the backup or throws:
		// it is never silently replaced by fresh credentials.
		const loaded = await readCredsFile(pathOf(CREDS_FILE), options)
		const creds = (loaded ? loaded.value : initAuthCreds()) as AuthenticationCreds

		return {
			state: {
				creds,
				keys: {
					get: async (type, ids) => {
						const data: { [_: string]: SignalDataTypeMap[typeof type] } = {}
						await Promise.all(
							ids.map(async id => {
								const value = await readKey(type, `${type}-${id}.json`)
								data[id] = (value ?? null) as SignalDataTypeMap[typeof type]
							})
						)

						return data
					},
					set: async data => {
						for (const category in data) {
							for (const id in data[category as keyof SignalDataTypeMap]) {
								const value = data[category as keyof SignalDataTypeMap]![id]
								const file = `${category}-${id}.json`
								if (value) await writeKey(value, file)
								else await removeKey(file)
							}
						}
					}
				}
			},
			saveCreds: async () => {
				return writeCredsFile(pathOf(CREDS_FILE), JSON.stringify(creds, BufferJSON.replacer))
			}
		}
	} catch (error) {
		if (options.lockSession) await releaseSessionLock(folder).catch(() => undefined)
		throw error
	}
}
