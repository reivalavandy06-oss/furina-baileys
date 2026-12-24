import { aesDecryptGCM, aesEncryptGCM, Curve } from '../../Utils/crypto'

describe('Curve.verify', () => {
	const message = Buffer.from('curve verify regression test')

	const makeSignature = () => {
		const keyPair = Curve.generateKeyPair()
		const signature = Buffer.from(Curve.sign(keyPair.private, message))
		return { publicKey: keyPair.public, signature }
	}

	it('accepts a valid signature', () => {
		const { publicKey, signature } = makeSignature()

		expect(Curve.verify(publicKey, message, signature)).toBe(true)
	})

	it('rejects a signature with one altered byte', () => {
		const { publicKey, signature } = makeSignature()
		const altered = Buffer.from(signature)
		altered[0] = altered[0]! ^ 0xff

		expect(Curve.verify(publicKey, message, altered)).toBe(false)
	})

	it('rejects a valid signature for a different message', () => {
		const { publicKey, signature } = makeSignature()

		expect(Curve.verify(publicKey, Buffer.from('different message'), signature)).toBe(false)
	})

	it('returns false for a malformed public key instead of throwing', () => {
		const { signature } = makeSignature()

		expect(() => Curve.verify(Buffer.alloc(31), message, signature)).not.toThrow()
		expect(Curve.verify(Buffer.alloc(31), message, signature)).toBe(false)
	})

	it('returns false for a malformed signature instead of throwing', () => {
		const { publicKey } = makeSignature()

		expect(() => Curve.verify(publicKey, message, Buffer.alloc(10))).not.toThrow()
		expect(Curve.verify(publicKey, message, Buffer.alloc(10))).toBe(false)
	})
})

describe('aesDecryptGCM', () => {
	const key = Buffer.alloc(32, 0x11)
	const iv = Buffer.alloc(12, 0x22)
	const aad = Buffer.from('aad-context')

	it('round-trips non-empty and empty plaintexts', () => {
		for (const plaintext of [Buffer.from('hello whatsapp'), Buffer.alloc(0)]) {
			const sealed = aesEncryptGCM(plaintext, key, iv, aad)
			expect(aesDecryptGCM(sealed, key, iv, aad)).toEqual(plaintext)
		}
	})

	it('rejects inputs shorter than the 16-byte GCM authentication tag', () => {
		const sealed = aesEncryptGCM(Buffer.from('12345678'), key, iv, aad)
		// 8-byte ciphertext + 4-byte truncated tag (12 bytes total): previously accepted via negative slice
		const truncated4ByteTag = Buffer.concat([sealed.subarray(0, 8), sealed.subarray(8, 12)])
		expect(() => aesDecryptGCM(truncated4ByteTag, key, iv, aad)).toThrow(/at least 16 bytes/)

		const emptySealed = aesEncryptGCM(Buffer.alloc(0), key, iv, aad)
		expect(() => aesDecryptGCM(emptySealed.subarray(0, 12), key, iv, aad)).toThrow(/at least 16 bytes/)
		expect(() => aesDecryptGCM(emptySealed.subarray(0, 8), key, iv, aad)).toThrow(/at least 16 bytes/)
		expect(() => aesDecryptGCM(emptySealed.subarray(0, 4), key, iv, aad)).toThrow(/at least 16 bytes/)
		expect(() => aesDecryptGCM(Buffer.alloc(0), key, iv, aad)).toThrow(/at least 16 bytes/)
	})

	it('rejects a tampered authentication tag', () => {
		const sealed = aesEncryptGCM(Buffer.from('secret'), key, iv, aad)
		sealed[sealed.length - 1]! ^= 0x01
		expect(() => aesDecryptGCM(sealed, key, iv, aad)).toThrow()
	})
})
