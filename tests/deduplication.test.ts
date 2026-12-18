import { describe, expect, it } from 'vitest'
import { BoundedDeduplicationCache } from '../src/detectors/deduplication.js'

describe('bounded deduplication', () => {
	it('accepts once and rejects a live duplicate', () => {
		const cache = new BoundedDeduplicationCache({ ttlMs: 1000, maxEntries: 10, now: () => 0 })
		expect(cache.checkAndAdd('a')).toBe(true)
		expect(cache.checkAndAdd('a')).toBe(false)
	})

	it('accepts an identifier again after expiry', () => {
		let now = 0
		const cache = new BoundedDeduplicationCache({ ttlMs: 1000, maxEntries: 10, now: () => now })
		expect(cache.checkAndAdd('a')).toBe(true)
		now = 1001
		expect(cache.checkAndAdd('a')).toBe(true)
	})

	it('never exceeds its configured capacity', () => {
		const cache = new BoundedDeduplicationCache({ ttlMs: 1000, maxEntries: 2, now: () => 0 })
		cache.checkAndAdd('a')
		cache.checkAndAdd('b')
		cache.checkAndAdd('c')
		expect(cache.size).toBe(2)
		expect(cache.checkAndAdd('a')).toBe(true)
	})
})
