import { Curve } from '../../Utils/crypto'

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
