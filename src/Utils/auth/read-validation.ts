import { BufferJSON } from '../generics'

export const missingFileOnly = (error: unknown): null => {
	if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return null
	throw error
}

export const parseAuthRecord = (raw: string): unknown => {
	try {
		return JSON.parse(raw, BufferJSON.reviver)
	} catch (cause) {
		const error = new SyntaxError('Stored authentication record is malformed')
		Object.defineProperty(error, 'cause', { value: cause })
		throw error
	}
}

export const assertCredentialsObject = (value: unknown): void => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('Stored authentication credentials are malformed')
	}
}

const isNonEmptyBytes = (value: unknown): boolean => value instanceof Uint8Array && value.byteLength > 0

const isKeyPair = (value: unknown): boolean => {
	if (!value || typeof value !== 'object') return false
	const pair = value as { public?: unknown; private?: unknown }
	return isNonEmptyBytes(pair.public) && isNonEmptyBytes(pair.private)
}

/**
 * Structural check for credentials that were loaded from storage.
 *
 * Deliberately lenient: it only requires the fields a session cannot exist
 * without. It does NOT require `me` / `account` (they do not exist before
 * pairing completes), does not pin key lengths, and ignores unknown extra
 * fields, so additive changes in newer Baileys versions never lock a bot out.
 */
export const assertCredentialsShape = (value: unknown): void => {
	assertCredentialsObject(value)

	const creds = value as Record<string, unknown>
	const invalid: string[] = []
	if (!isKeyPair(creds.noiseKey)) invalid.push('noiseKey')
	if (!isKeyPair(creds.signedIdentityKey)) invalid.push('signedIdentityKey')
	if (
		typeof creds.registrationId !== 'number' ||
		!Number.isInteger(creds.registrationId) ||
		creds.registrationId < 0
	) {
		invalid.push('registrationId')
	}

	if (invalid.length > 0) {
		throw new Error(`Stored authentication credentials are incomplete (${invalid.join(', ')})`)
	}
}

export const storedString = (value: unknown): string => {
	if (typeof value !== 'string') throw new Error('Stored authentication record is malformed')
	return value
}
