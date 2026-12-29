import { Boom } from '@hapi/boom'
import { proto } from '../../../WAProto/index.js'
import { Curve } from '../../Utils/crypto'
import { verifyNoiseCertificateChain } from '../../Utils/noise-handler'

type KeyPair = ReturnType<typeof Curve.generateKeyPair>
type Details = proto.CertChain.NoiseCertificate.IDetails
type Certificate = proto.CertChain.INoiseCertificate

const encodeDetails = (details: Details) =>
	proto.CertChain.NoiseCertificate.Details.encode(proto.CertChain.NoiseCertificate.Details.create(details)).finish()

const encodeChain = (leaf: Certificate | undefined, intermediate: Certificate | undefined) =>
	proto.CertChain.encode(
		proto.CertChain.create({
			...(leaf ? { leaf } : {}),
			...(intermediate ? { intermediate } : {})
		})
	).finish()

const sign = (privateKey: Uint8Array, data: Uint8Array) => Buffer.from(Curve.sign(privateKey, data))

const makeBase = (rootSerial = 42) => {
	const keys: { root: KeyPair; intermediate: KeyPair; server: KeyPair; wrong: KeyPair } = {
		root: Curve.generateKeyPair(),
		intermediate: Curve.generateKeyPair(),
		server: Curve.generateKeyPair(),
		wrong: Curve.generateKeyPair()
	}
	const serials = { root: rootSerial, intermediate: 7, leaf: 9 }
	const intermediateDetails = encodeDetails({
		serial: serials.intermediate,
		issuerSerial: serials.root,
		key: keys.intermediate.public
	})
	const leafDetails = encodeDetails({
		serial: serials.leaf,
		issuerSerial: serials.intermediate,
		key: keys.server.public
	})
	const intermediateSignature = sign(keys.root.private, intermediateDetails)
	const leafSignature = sign(keys.intermediate.private, leafDetails)
	const chain = encodeChain(
		{ details: leafDetails, signature: leafSignature },
		{ details: intermediateDetails, signature: intermediateSignature }
	)

	return {
		keys,
		serials,
		intermediateDetails,
		leafDetails,
		intermediateSignature,
		leafSignature,
		chain,
		root: { publicKey: keys.root.public, serial: serials.root }
	}
}

const chainWithIntermediateDetails = (
	base: ReturnType<typeof makeBase>,
	details: Uint8Array,
	signer: Uint8Array = base.keys.root.private
) =>
	encodeChain(
		{ details: base.leafDetails, signature: base.leafSignature },
		{ details, signature: sign(signer, details) }
	)

const chainWithLeafDetails = (
	base: ReturnType<typeof makeBase>,
	details: Uint8Array,
	signer: Uint8Array = base.keys.intermediate.private
) =>
	encodeChain(
		{ details, signature: sign(signer, details) },
		{ details: base.intermediateDetails, signature: base.intermediateSignature }
	)

const expectBoom400 = (fn: () => unknown, message: string) => {
	try {
		fn()
	} catch (error) {
		expect(error).toBeInstanceOf(Boom)
		expect(error).toMatchObject({ message, output: { statusCode: 400 } })
		return
	}

	throw new Error('expected Boom 400')
}

describe('verifyNoiseCertificateChain', () => {
	it('accepts a valid chain with a root override', () => {
		const base = makeBase()

		expect(() => verifyNoiseCertificateChain(base.chain, base.keys.server.public, base.root)).not.toThrow()
	})

	it('rejects a chain whose leaf key does not match the server static key', () => {
		const base = makeBase()

		expectBoom400(
			() => verifyNoiseCertificateChain(base.chain, base.keys.wrong.public, base.root),
			'noise leaf certificate key mismatch'
		)
	})

	it('rejects an intermediate certificate signed by another key', () => {
		const base = makeBase()
		const chain = chainWithIntermediateDetails(base, base.intermediateDetails, base.keys.wrong.private)

		expectBoom400(
			() => verifyNoiseCertificateChain(chain, base.keys.server.public, base.root),
			'noise intermediate certificate signature invalid'
		)
	})

	it('rejects a leaf certificate signed by another key', () => {
		const base = makeBase()
		const chain = chainWithLeafDetails(base, base.leafDetails, base.keys.wrong.private)

		expectBoom400(
			() => verifyNoiseCertificateChain(chain, base.keys.server.public, base.root),
			'noise leaf certificate signature invalid'
		)
	})

	it('rejects an intermediate certificate with the wrong issuer serial', () => {
		const base = makeBase()
		const details = encodeDetails({
			serial: base.serials.intermediate,
			issuerSerial: base.serials.root + 1,
			key: base.keys.intermediate.public
		})

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(chainWithIntermediateDetails(base, details), base.keys.server.public, base.root),
			'noise intermediate issuer serial mismatch'
		)
	})

	it('rejects a leaf certificate whose issuer serial differs from the intermediate serial', () => {
		const base = makeBase()
		const details = encodeDetails({
			serial: base.serials.leaf,
			issuerSerial: base.serials.intermediate + 1,
			key: base.keys.server.public
		})

		expectBoom400(
			() => verifyNoiseCertificateChain(chainWithLeafDetails(base, details), base.keys.server.public, base.root),
			'noise leaf issuer serial mismatch'
		)
	})

	it('rejects a chain without a leaf certificate', () => {
		const base = makeBase()
		const chain = encodeChain(undefined, {
			details: base.intermediateDetails,
			signature: base.intermediateSignature
		})

		expectBoom400(
			() => verifyNoiseCertificateChain(chain, base.keys.server.public, base.root),
			'invalid noise leaf certificate'
		)
	})

	it('rejects a chain without an intermediate certificate', () => {
		const base = makeBase()
		const chain = encodeChain({ details: base.leafDetails, signature: base.leafSignature }, undefined)

		expectBoom400(
			() => verifyNoiseCertificateChain(chain, base.keys.server.public, base.root),
			'invalid noise intermediate certificate'
		)
	})

	it('rejects missing or empty certificate details and signatures', () => {
		const base = makeBase()

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					encodeChain(
						{ details: new Uint8Array(0), signature: base.leafSignature },
						{ details: base.intermediateDetails, signature: base.intermediateSignature }
					),
					base.keys.server.public,
					base.root
				),
			'invalid noise leaf certificate'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					encodeChain(
						{ details: base.leafDetails, signature: new Uint8Array(0) },
						{ details: base.intermediateDetails, signature: base.intermediateSignature }
					),
					base.keys.server.public,
					base.root
				),
			'invalid noise leaf certificate'
		)
	})

	it('rejects missing required fields in the intermediate details', () => {
		const base = makeBase()

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithIntermediateDetails(
						base,
						encodeDetails({ issuerSerial: base.serials.root, key: base.keys.intermediate.public })
					),
					base.keys.server.public,
					base.root
				),
			'missing noise intermediate certificate serial'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithIntermediateDetails(
						base,
						encodeDetails({ serial: base.serials.intermediate, key: base.keys.intermediate.public })
					),
					base.keys.server.public,
					base.root
				),
			'missing noise intermediate certificate issuer serial'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithIntermediateDetails(
						base,
						encodeDetails({
							serial: base.serials.intermediate,
							issuerSerial: base.serials.root
						})
					),
					base.keys.server.public,
					base.root
				),
			'missing noise intermediate certificate key'
		)
	})

	it('rejects missing required fields in the leaf details', () => {
		const base = makeBase()

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithLeafDetails(
						base,
						encodeDetails({ issuerSerial: base.serials.intermediate, key: base.keys.server.public })
					),
					base.keys.server.public,
					base.root
				),
			'missing noise leaf certificate serial'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithLeafDetails(base, encodeDetails({ serial: base.serials.leaf, key: base.keys.server.public })),
					base.keys.server.public,
					base.root
				),
			'missing noise leaf certificate issuer serial'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithLeafDetails(
						base,
						encodeDetails({ serial: base.serials.leaf, issuerSerial: base.serials.intermediate })
					),
					base.keys.server.public,
					base.root
				),
			'missing noise leaf certificate key'
		)
	})

	it('rejects malformed certificate details as Boom 400', () => {
		const base = makeBase()

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithIntermediateDetails(base, new Uint8Array([0x08])),
					base.keys.server.public,
					base.root
				),
			'invalid noise intermediate certificate details'
		)

		expectBoom400(
			() =>
				verifyNoiseCertificateChain(
					chainWithLeafDetails(base, new Uint8Array([0x08])),
					base.keys.server.public,
					base.root
				),
			'invalid noise leaf certificate details'
		)
	})

	it('rejects bytes that are not a CertChain', () => {
		const base = makeBase()

		expectBoom400(
			() => verifyNoiseCertificateChain(new Uint8Array([0x0a]), base.keys.server.public, base.root),
			'invalid noise certificate chain'
		)
	})

	it('rejects a chain built with a random root when using the default root', () => {
		const base = makeBase(0)

		expectBoom400(
			() => verifyNoiseCertificateChain(base.chain, base.keys.server.public),
			'noise intermediate certificate signature invalid'
		)
	})
})
