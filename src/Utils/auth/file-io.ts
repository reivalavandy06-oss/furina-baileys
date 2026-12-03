// furina-baileys — auth/file-io.ts
// Crash-safe primitives shared by every file-based auth store.
//
// Invariants (the reason this module exists):
//  1. A record on disk is either the complete old version or the complete new
//     version, never a truncated one: write to `<file>.tmp`, fsync, rename.
//  2. After the first successful save, `creds.json` keeps a last-known-good copy
//     in `creds.json.bak`; the backup is only ever overwritten with validated content.
//  3. A missing `creds.json` is restored from a valid backup. A corrupt or missing
//     record with an invalid backup throws; fresh credentials are never substituted.
//  4. Locks are reference counted, so the lock table cannot grow without bound.

import { open, readdir, readFile, rename, unlink } from 'fs/promises'
import { dirname, join, resolve } from 'path'
import type { SignalDataTypeMap } from '../../Types'
import { assertCredentialsShape, missingFileOnly, parseAuthRecord } from './read-validation'

export const CREDS_FILE = 'creds.json'
export const BACKUP_SUFFIX = '.bak'
export const TEMP_SUFFIX = '.tmp'
export const QUARANTINE_MARK = '.corrupt-'

/**
 * Signal record types written as `<type>-<id>.json`. Only `clear()` and the orphan
 * sweep use this list, to avoid touching unrelated files that share the folder;
 * reads and writes stay type-agnostic. The type-level check below fails the build
 * when `SignalDataTypeMap` gains or loses a type that this list does not mirror.
 */
export const AUTH_KEY_TYPES = [
	'pre-key',
	'session',
	'sender-key',
	'sender-key-memory',
	'app-state-sync-key',
	'app-state-sync-version',
	'lid-mapping',
	'device-list',
	'tctoken',
	'identity-key'
] as const

type ListedKeyType = (typeof AUTH_KEY_TYPES)[number]
type AssertTrue<T extends true> = T
export type AuthKeyTypesInSync = AssertTrue<
	[Exclude<keyof SignalDataTypeMap, ListedKeyType>, Exclude<ListedKeyType, keyof SignalDataTypeMap>] extends [
		never,
		never
	]
		? true
		: false
>

// Suffixes can stack: the temp file of a backup write is `creds.json.bak.tmp`.
const FAMILY_SUFFIX = /(?:\.(?:bak|tmp|corrupt-\d+-\d+))+$/

/** True for `creds.json`, `<known type>-*.json` and their `.bak` / `.tmp` / `.corrupt-*` siblings. */
export const isAuthFileName = (name: string): boolean => {
	const base = name.replace(FAMILY_SUFFIX, '')
	if (!base.endsWith('.json')) return false
	if (base === CREDS_FILE) return true
	return AUTH_KEY_TYPES.some(type => base.startsWith(`${type}-`) || base.startsWith(`${type}__`))
}

/** Maps a record key to a safe single path component without changing normal names. */
export const safeAuthFileName = (name: string): string => {
	const sanitized = name.replace(/[\\/]/g, '__').replace(/:/g, '-')
	if (sanitized === '.') return '__dot__'
	if (sanitized === '..') return '__dotdot__'
	return sanitized
}

export type CorruptKeyMode = 'throw' | 'quarantine'

export interface RecoveryEvent {
	type: 'creds-restored-from-backup' | 'key-quarantined'
	/** Record key, for example `creds.json` or `session-123.json`. */
	key: string
	/** Why the primary record was rejected. */
	reason: unknown
	/** Where a copy of the corrupt file was kept, or null when it could not be kept. */
	quarantinedTo: string | null
}

export interface AuthRecoveryOptions {
	/**
	 * What to do when a non-credentials record cannot be decoded.
	 * `throw` (default) keeps the historical strict behaviour; `quarantine` moves the
	 * file aside, treats the record as missing and lets Signal rebuild it.
	 * Credentials are never quarantined: they are restored from backup or the error is thrown.
	 */
	onCorruptKey?: CorruptKeyMode
	/** Called whenever a record was recovered. A throwing listener is ignored. */
	onRecovery?: (event: RecoveryEvent) => void
}

export interface FileAuthOptions extends AuthRecoveryOptions {
	/** fsync Signal key files too (default true). creds.json is always fsynced. */
	fsyncKeys?: boolean
	/** Enable a cross-process session lock for the folder (default false). */
	lockSession?: boolean
	/** Maximum number of `.corrupt-*` files retained (default 20). */
	maxQuarantineFiles?: number
}

export const emitRecovery = (options: AuthRecoveryOptions, event: RecoveryEvent): void => {
	try {
		options.onRecovery?.(event)
	} catch {
		// A faulty listener must never break session recovery.
	}
}

// ── reference-counted per-file lock ──────────────────────────────────────

interface LockEntry {
	tail: Promise<void>
	refs: number
}

const locks = new Map<string, LockEntry>()

/** Number of lock entries currently alive (0 when nothing is running or queued). */
export const pendingFileLocks = (): number => locks.size

/**
 * Runs `task` exclusively per file. `foo.json`, `foo.json.bak`, `foo.json.tmp` and
 * `foo.json.corrupt-*` share one lock. Entries are dropped as soon as nobody holds or
 * awaits them, so the table cannot leak.
 */
export const withFileLock = async <T>(path: string, task: () => Promise<T>): Promise<T> => {
	const key = resolve(path).replace(FAMILY_SUFFIX, '')

	let entry = locks.get(key)
	if (!entry) {
		entry = { tail: Promise.resolve(), refs: 0 }
		locks.set(key, entry)
	}

	// Registering interest and queueing are synchronous, so the entry cannot be
	// dropped while anyone is still waiting on it.
	const owner = entry
	owner.refs++
	const previous = owner.tail
	let release: () => void = () => undefined
	owner.tail = new Promise<void>(done => {
		release = done
	})

	try {
		await previous
		return await task()
	} finally {
		release()
		owner.refs--
		if (owner.refs === 0 && locks.get(key) === owner) locks.delete(key)
	}
}

// ── atomic file primitives ───────────────────────────────────────────────

const syncDirectory = async (directory: string): Promise<void> => {
	try {
		const handle = await open(directory, 'r')
		try {
			await handle.sync()
		} finally {
			await handle.close()
		}
	} catch {
		// Not every platform or mount supports fsync on a directory (Windows, some Android mounts).
	}
}

/**
 * Replaces `path` with `data` so that a crash (even SIGKILL) at any point leaves
 * either the complete old file or the complete new file. Callers serialise access
 * with {@link withFileLock}.
 */
export const atomicWriteFile = async (path: string, data: string, durable = true): Promise<void> => {
	const temp = path + TEMP_SUFFIX

	try {
		const handle = await open(temp, 'w', 0o600)
		try {
			await handle.writeFile(data, 'utf-8')
			if (durable) await handle.sync()
		} finally {
			await handle.close()
		}

		await rename(temp, path)
	} catch (error) {
		await unlink(temp).catch(() => undefined)
		throw error
	}

	if (durable) await syncDirectory(dirname(path))
}

/** Reads a UTF-8 file; a missing file is `null`, every other error propagates. */
export const readTextOrNull = async (path: string): Promise<string | null> => {
	try {
		return await readFile(path, { encoding: 'utf-8' })
	} catch (error) {
		return missingFileOnly(error)
	}
}

let quarantineSequence = 0
const quarantineName = (path: string) => `${path}${QUARANTINE_MARK}${Date.now()}-${quarantineSequence++}`

/** Moves a corrupt file aside. Resolves to the new path, or null when it was already gone. */
export const quarantineFile = async (path: string): Promise<string | null> => {
	const target = quarantineName(path)
	try {
		await rename(path, target)
		return target
	} catch (error) {
		return missingFileOnly(error)
	}
}

/** Keeps a copy of corrupt content for forensics without ever removing the original first. */
const preserveCopy = async (path: string, raw: string): Promise<string | null> => {
	const target = quarantineName(path)
	try {
		await atomicWriteFile(target, raw, false)
		return target
	} catch {
		return null
	}
}

// ── credentials: validation, backup rotation, auto-restore ───────────────

export interface LoadedCreds {
	raw: string
	value: unknown
}

const parseValidCreds = (raw: string): unknown => {
	const value = parseAuthRecord(raw)
	assertCredentialsShape(value)
	return value
}

const isValidCredsText = (raw: string): boolean => {
	try {
		parseValidCreds(raw)
		return true
	} catch {
		return false
	}
}

const readValidBackup = async (path: string): Promise<LoadedCreds | null> => {
	try {
		const raw = await readTextOrNull(path + BACKUP_SUFFIX)
		return raw === null ? null : { raw, value: parseValidCreds(raw) }
	} catch {
		return null
	}
}

/**
 * Ensures a validated primary has a usable backup. Does not overwrite a valid
 * backup; a missing or invalid backup is replaced from the validated primary.
 */
const ensureBackupFromPrimary = async (path: string, raw: string): Promise<void> => {
	const backupPath = path + BACKUP_SUFFIX
	const backup = await readTextOrNull(backupPath)
	if (backup === null || !isValidCredsText(backup)) {
		await atomicWriteFile(backupPath, raw)
	}
}

/**
 * Reads the backup when the primary is missing. Unlike `readValidBackup`, this
 * never turns malformed content or an I/O failure into "no backup": a missing
 * primary must not silently become a brand-new session.
 */
const readBackupForMissingPrimary = async (path: string): Promise<LoadedCreds | null> => {
	const raw = await readTextOrNull(path + BACKUP_SUFFIX)
	if (raw === null) return null

	try {
		return { raw, value: parseValidCreds(raw) }
	} catch (cause) {
		const error = new Error('Stored authentication backup is malformed and primary credentials are missing')
		Object.defineProperty(error, 'cause', { value: cause })
		throw error
	}
}

/**
 * Loads `creds.json`.
 *  - missing file, no `.bak`   -> null (a genuinely new session)
 *  - missing file, valid `.bak`-> backup restored to primary, backup kept, `onRecovery` fired
 *  - missing file, invalid `.bak` -> throws; a new session is NEVER initialized
 *  - valid file                -> its content; missing/invalid `.bak` repaired from primary
 *  - corrupt, valid `.bak`     -> backup restored (corrupt copy kept), `onRecovery` fired
 *  - corrupt, no valid `.bak`  -> throws; fresh credentials are NEVER substituted
 */
export const readCredsFile = (path: string, options: AuthRecoveryOptions = {}): Promise<LoadedCreds | null> =>
	withFileLock(path, async () => {
		const raw = await readTextOrNull(path)
		if (raw === null) {
			const backup = await readBackupForMissingPrimary(path)
			if (!backup) return null

			await atomicWriteFile(path, backup.raw)
			emitRecovery(options, {
				type: 'creds-restored-from-backup',
				key: CREDS_FILE,
				reason: new Error('Primary credentials file is missing; restored from backup'),
				quarantinedTo: null
			})

			return backup
		}

		let value: unknown
		try {
			value = parseValidCreds(raw)
		} catch (primaryError) {
			const backup = await readValidBackup(path)
			if (!backup) throw primaryError

			// Copy first, then overwrite in place: creds.json must never be missing.
			const quarantinedTo = await preserveCopy(path, raw)
			await atomicWriteFile(path, backup.raw)
			emitRecovery(options, {
				type: 'creds-restored-from-backup',
				key: CREDS_FILE,
				reason: primaryError,
				quarantinedTo
			})

			return backup
		}

		await ensureBackupFromPrimary(path, raw)
		return { raw, value }
	})

/**
 * Persists `creds.json` atomically and rotates the backup.
 * The first save establishes a validated `.bak` before the primary. Later saves
 * replace `.bak` with the previous primary only after that primary validated, so
 * a corrupt primary can never overwrite a good backup. An identical save also
 * repairs a missing or invalid backup from the validated primary.
 */
export const writeCredsFile = (path: string, json: string): Promise<void> =>
	withFileLock(path, async () => {
		// Refuse to persist anything that could not be loaded back.
		parseValidCreds(json)

		const current = await readTextOrNull(path)
		if (current === json) {
			await ensureBackupFromPrimary(path, current)
			return
		}

		const backupPath = path + BACKUP_SUFFIX
		if (current === null) {
			const existingBackup = await readTextOrNull(backupPath)
			if (existingBackup === null || !isValidCredsText(existingBackup)) {
				// First save, or no usable backup: establish a known-good backup
				// before touching the primary. If this fails, the primary is unchanged.
				await atomicWriteFile(backupPath, json)
			}

			await atomicWriteFile(path, json)
			return
		}

		if (isValidCredsText(current)) {
			await atomicWriteFile(backupPath, current)
		}

		await atomicWriteFile(path, json)
	})

// ── decoded records (Signal keys) ────────────────────────────────────────

/**
 * Reads and decodes one record. I/O errors always propagate; only a failure inside
 * `decode` counts as corruption, and only then may `onCorruptKey: 'quarantine'` apply.
 */
export const readDecodedRecord = <T>(
	path: string,
	key: string,
	decode: (raw: string) => T,
	options: AuthRecoveryOptions = {}
): Promise<T | undefined> =>
	withFileLock(path, async () => {
		const raw = await readTextOrNull(path)
		if (raw === null) return undefined

		try {
			return decode(raw)
		} catch (error) {
			if (options.onCorruptKey !== 'quarantine') throw error

			const quarantinedTo = await quarantineFile(path)
			emitRecovery(options, { type: 'key-quarantined', key, reason: error, quarantinedTo })
			return undefined
		}
	})

// ── folder helpers ───────────────────────────────────────────────────────

/** Removes `.tmp` leftovers of writes that were interrupted by a crash. */
export const sweepTempFiles = async (folder: string): Promise<void> => {
	const names = await readdir(folder)
	await Promise.all(
		names
			.filter(name => name.endsWith(TEMP_SUFFIX) && isAuthFileName(name))
			.map(name => {
				const file = join(folder, name)
				return withFileLock(file, () => unlink(file)).catch(() => undefined)
			})
	)
}

const MAX_QUARANTINE_DEFAULT = 20

/** Bounds `.corrupt-*` files to at most `max` (default 20), deleting the oldest. */
export const pruneQuarantineFiles = async (folder: string, max = MAX_QUARANTINE_DEFAULT): Promise<void> => {
	const names = (await readdir(folder)).filter(name => name.includes(QUARANTINE_MARK) && isAuthFileName(name))
	if (names.length <= max) return
	// Sort by the timestamp embedded in the quarantine name (corrupt-<ts>-<seq>).
	const sorted = names.slice().sort((a, b) => {
		const ta = Number((a.match(/corrupt-(\d+)-/) || [])[1] || 0)
		const tb = Number((b.match(/corrupt-(\d+)-/) || [])[1] || 0)
		return ta - tb
	})
	const toDelete = sorted.slice(0, sorted.length - max)
	await Promise.all(
		toDelete.map(name => {
			const file = join(folder, name)
			return withFileLock(file, () => unlink(file)).catch(() => undefined)
		})
	)
}

// ── cross-process session lock (opt-in) ──────────────────────────────────

const sessionLockTokens = new Map<string, string>()

const lockFileName = (folder: string) => join(folder, '.session.lock')

const isPidAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0)
		return true
	} catch {
		return false
	}
}

export const acquireSessionLock = async (folder: string): Promise<void> => {
	const file = lockFileName(folder)
	const key = resolve(folder)

	for (let attempt = 0; attempt < 10; attempt++) {
		const token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2)}`
		const payload = `pid=${process.pid}\ntoken=${token}\ntimestamp=${Date.now()}\n`

		try {
			const handle = await open(file, 'wx')
			try {
				await handle.writeFile(payload, 'utf-8')
				await handle.sync().catch(() => undefined)
			} finally {
				await handle.close()
			}
			await syncDirectory(dirname(file)).catch(() => undefined)
			sessionLockTokens.set(key, token)
			return
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== 'EEXIST') throw error
		}

		let existing = ''
		try {
			existing = await readFile(file, 'utf-8')
		} catch (readError) {
			if ((readError as NodeJS.ErrnoException)?.code === 'ENOENT') continue
			throw readError
		}

		const pidMatch = existing.match(/^pid=(\d+)/m)
		const pid = pidMatch ? Number(pidMatch[1]) : NaN
		if (!Number.isNaN(pid) && pid !== process.pid && isPidAlive(pid)) {
			throw new Error(`Session folder is locked by another process (pid ${pid})`)
		}

		// stale (dead pid) or same-process re-acquire: remove then retry exclusive create
		await unlink(file).catch(() => undefined)
	}

	throw new Error('Unable to acquire session lock')
}

export const releaseSessionLock = async (folder: string): Promise<void> => {
	const file = lockFileName(folder)
	const key = resolve(folder)
	const token = sessionLockTokens.get(key)
	sessionLockTokens.delete(key)

	try {
		const content = await readFile(file, 'utf-8')
		const expected = token ? `token=${token}` : `pid=${process.pid}`
		if (content.split(/\r?\n/).includes(expected)) await unlink(file).catch(() => undefined)
	} catch {
		// ignore
	}
}

/** Record files only: no `.bak`, `.tmp`, `.corrupt-*` and nothing that is not JSON. */
export const listRecordFiles = async (folder: string): Promise<string[]> =>
	(await readdir(folder)).filter(name => name.endsWith('.json') && isAuthFileName(name))

/** Deletes authentication files only; unrelated files in the same folder are left alone. */
export const clearAuthFiles = async (folder: string): Promise<void> => {
	for (const name of await readdir(folder)) {
		if (!isAuthFileName(name)) continue

		const file = join(folder, name)
		await withFileLock(file, () => unlink(file)).catch(() => undefined)
	}
}
