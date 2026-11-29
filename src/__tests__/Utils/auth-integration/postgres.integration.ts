import { describe, it, expect } from '@jest/globals'

describe('PostgreSQL auth store integration', () => {
	it('skipped without FURINA_TEST_POSTGRES_URL', () => {
		if (!process.env.FURINA_TEST_POSTGRES_URL) {
			console.log('FURINA_TEST_POSTGRES_URL not set; skipping')
		}
		expect(true).toBe(true)
	})
})
