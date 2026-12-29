import { BufferJSON, generateRegistrationId } from '../../Utils/generics'

describe('BufferJSON', () => {
	const originalObject = {
		id: 1,
		key: Buffer.from([1, 2, 3, 4, 5]),
		nested: {
			data: Buffer.from([6, 7, 8])
		}
	}

	const legacyJsonString = '{"id":1,"key":{"0":1,"1":2,"2":3,"3":4,"4":5},"nested":{"data":{"0":6,"1":7,"2":8}}}'

	it('should correctly perform a round trip (stringify with replacer, parse with reviver)', () => {
		const serialized = JSON.stringify(originalObject, BufferJSON.replacer)

		expect(serialized).toContain('"type":"Buffer"')
		expect(serialized).not.toContain('"data":[1,2,3,4,5]')

		const revived = JSON.parse(serialized, BufferJSON.reviver)

		expect(Buffer.isBuffer(revived.key)).toBe(true)
		expect(Buffer.isBuffer(revived.nested.data)).toBe(true)
		expect(revived.key).toEqual(originalObject.key)
		expect(revived).toEqual(originalObject)
	})

	it('should correctly revive a legacy JSON string with object-like buffers', () => {
		const revived = JSON.parse(legacyJsonString, BufferJSON.reviver)

		expect(Buffer.isBuffer(revived.key)).toBe(true)
		expect(Buffer.isBuffer(revived.nested.data)).toBe(true)
		expect(revived.key).toEqual(originalObject.key)
		expect(revived.nested.data).toEqual(originalObject.nested.data)
		expect(revived.id).toEqual(originalObject.id)
	})

	it('should not corrupt legitimate objects that are not buffers', () => {
		const legitimateProtoObject = {
			'0': 'some-value',
			'1': 'another-value'
		}
		const jsonString = JSON.stringify(legitimateProtoObject)
		const revived = JSON.parse(jsonString, BufferJSON.reviver)

		expect(Buffer.isBuffer(revived)).toBe(false)
		expect(revived).toEqual(legitimateProtoObject)
	})

	it('should not convert other objects or null values', () => {
		const otherObject = {
			a: 1,
			b: 2,
			c: null,
			d: { '0': 1, foo: 'bar' }
		}
		const jsonString = JSON.stringify(otherObject)
		const revived = JSON.parse(jsonString, BufferJSON.reviver)

		expect(Buffer.isBuffer(revived.a)).toBe(false)
		expect(revived.c).toBeNull()
		expect(Buffer.isBuffer(revived.d)).toBe(false)
		expect(revived).toEqual(otherObject)
	})

	it('should correctly handle an empty object', () => {
		const revived = JSON.parse('{}', BufferJSON.reviver)
		expect(revived).toEqual({})
	})

	it('should not convert objects with digit-prefixed keys such as JIDs into buffers', () => {
		const jidMap = {
			'573001234567@s.whatsapp.net': 1,
			'120363012345678901@g.us': 42
		}
		const revived = JSON.parse(JSON.stringify(jidMap), BufferJSON.reviver)

		expect(Buffer.isBuffer(revived)).toBe(false)
		expect(revived).toEqual(jidMap)
	})

	it('should not convert objects with non-contiguous keys or out-of-range numeric values into buffers', () => {
		const nonContiguous = { '1': 10, '2': 20 }
		const sparse = { '0': 1, '2': 3 }
		const outOfRange = { '0': 256, '1': 1 }
		const negative = { '0': -1 }
		const fractional = { '0': 1.5 }

		for (const obj of [nonContiguous, sparse, outOfRange, negative, fractional]) {
			const revived = JSON.parse(JSON.stringify(obj), BufferJSON.reviver)
			expect(Buffer.isBuffer(revived)).toBe(false)
			expect(revived).toEqual(obj)
		}
	})

describe('generateRegistrationId', () => {
	const SAMPLES = 2000

	it('returns integers within 1..16380, like WA Web', () => {
		for (let i = 0; i < SAMPLES; i++) {
			const id = generateRegistrationId()
			expect(Number.isInteger(id)).toBe(true)
			expect(id).toBeGreaterThanOrEqual(1)
			expect(id).toBeLessThanOrEqual(16380)
		}
	})

	it('uses the full 14-bit range rather than a single byte', () => {
		const ids = Array.from({ length: SAMPLES }, () => generateRegistrationId())
		// A single byte could never exceed 255; the odds of 2000 14-bit samples all being <= 255 are ~(1/64)^2000
		expect(Math.max(...ids)).toBeGreaterThan(255)
		// Roughly 98% of uniform 14-bit values exceed 255
		expect(ids.filter(id => id > 255).length).toBeGreaterThan(SAMPLES * 0.9)
		// Upper bits (8..13) should be exercised
		expect(ids.some(id => (id & 0x2000) !== 0)).toBe(true)
	})
})
})
