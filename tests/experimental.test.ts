import { describe, expect, it } from 'vitest'
import { resolveDetectionMode } from '../src/detectors/experimental.js'

describe('experimental detector fallback', () => {
	it('keeps standard mode standard', () => {
		expect(resolveDetectionMode('standard')).toEqual({ requested: 'standard', active: 'standard' })
	})

	it('falls back when the verified hook is unavailable', () => {
		const resolution = resolveDetectionMode('experimental')
		expect(resolution.active).toBe('standard')
		expect(resolution.fallbackReason).toContain('post-decryption')
	})

	it('activates only an explicitly available capability', () => {
		expect(
			resolveDetectionMode('experimental', { available: true, reason: 'tested', pinnedBaileysCommit: 'commit' }).active
		).toBe('experimental')
	})
})
