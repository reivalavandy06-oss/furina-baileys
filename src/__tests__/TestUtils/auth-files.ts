import { rm } from 'node:fs/promises'

const RETRYABLE_CODES = new Set(['ENOTEMPTY', 'EBUSY', 'EPERM'])

/**
 * Removes a temporary auth folder. When a test hits its timeout an in-flight
 * atomic write can still be racing with cleanup; retrying briefly keeps the
 * resulting ENOTEMPTY from masking the real failure.
 */
export const removeAuthDir = async (dir: string): Promise<void> => {
	for (let attempt = 0; ; attempt++) {
		try {
			await rm(dir, { recursive: true, force: true })
			return
		} catch (error) {
			const code = (error as NodeJS.ErrnoException)?.code
			if (!code || !RETRYABLE_CODES.has(code) || attempt >= 4) throw error
			await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)))
		}
	}
}
