// furina-baileys — auth/sqlite-permissions.ts
// Harden SQLite auth file permissions (POSIX only).
//
// `:memory:` and `file:` URI paths are skipped because chmod does not apply.

import { chmod } from 'fs/promises'

const isSpecialPath = (file: string): boolean => file === ':memory:' || file.startsWith('file:')

/**
 * Sets `0o600` on the SQLite main file and its WAL/SHM sidecars that already
 * exist when this runs. Sidecars created later follow SQLite/driver behavior.
 * A `:memory:` or `file:` URI path is a no-op.
 */
export const hardenSqliteAuthFile = async (file: string): Promise<void> => {
	if (process.platform === 'win32' || isSpecialPath(file)) return

	for (const path of [file, `${file}-wal`, `${file}-shm`]) {
		try {
			await chmod(path, 0o600)
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
		}
	}
}
