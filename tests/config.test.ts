import { describe, expect, it } from 'vitest'
import { configSchema, normalizePhoneNumber } from '../src/config.js'

const validConfig = {
	whatsapp: { targetNumber: '12025550123', authDirectory: 'auth', autoReconnect: true },
	detection: {
		mode: 'standard',
		ignoreOutgoing: true,
		ignoreHistory: true,
		preventDuplicates: true,
		duplicateTtlMs: 600_000,
		duplicateMaxEntries: 10_000,
		allowGroups: false,
		allowBroadcasts: false
	},
	trigger: {
		type: 'text',
		text: 'MESSAGE DETECTED',
		imagePath: 'assets/trigger.png',
		soundPath: 'assets/trigger.wav',
		maxImageBytes: 1024,
		popupDurationMs: 3000
	},
	performance: { enabled: true, exportCsv: true, logDirectory: 'logs' },
	reconnect: { initialDelayMs: 1000, maxDelayMs: 30_000, multiplier: 2, jitterRatio: 0.2 }
} as const

describe('configuration', () => {
	it.each([
		['+1 202 555 0123', '12025550123'],
		['1 (202) 555-0123', '12025550123'],
		['12025550123', '12025550123']
	])('normalizes %s', (input, expected) => {
		expect(normalizePhoneNumber(input)).toBe(expected)
	})

	it.each(['abc', '123', '++12025550123', '1202.5550123'])('rejects invalid phone number %s', input => {
		expect(() => normalizePhoneNumber(input)).toThrow()
	})

	it('accepts the default configuration', () => {
		expect(configSchema.parse(validConfig).whatsapp.targetNumber).toBe('12025550123')
	})

	it('rejects unsafe image limits', () => {
		expect(() =>
			configSchema.parse({ ...validConfig, trigger: { ...validConfig.trigger, maxImageBytes: 1025 } })
		).toThrow()
	})

	it('requires an endpoint for API triggers', () => {
		expect(() => configSchema.parse({ ...validConfig, trigger: { ...validConfig.trigger, type: 'api' } })).toThrow()
	})

	it('rejects reconnect ranges where the initial delay exceeds the cap', () => {
		expect(() =>
			configSchema.parse({
				...validConfig,
				reconnect: { ...validConfig.reconnect, initialDelayMs: 40_000, maxDelayMs: 30_000 }
			})
		).toThrow()
	})
})
