import { DisconnectReason, type ReconnectContext } from 'baileys'
import { describe, expect, it } from 'vitest'
import { createReconnectPolicy } from '../src/whatsapp/reconnect.js'

const config = { initialDelayMs: 1000, maxDelayMs: 30_000, multiplier: 2, jitterRatio: 0.2 }
const context = (overrides: Partial<ReconnectContext> = {}): ReconnectContext => ({
	attempt: 1,
	isLoggedIn: true,
	initiatedBy: 'transport',
	error: undefined,
	statusCode: undefined,
	...overrides
})

describe('reconnect policy', () => {
	it('uses bounded exponential backoff without jitter at the midpoint', () => {
		const policy = createReconnectPolicy(config, true, () => 0.5)
		expect(policy(context({ attempt: 1 }))).toBe(1000)
		expect(policy(context({ attempt: 2 }))).toBe(2000)
		expect(policy(context({ attempt: 20 }))).toBe(30_000)
	})

	it.each([
		DisconnectReason.loggedOut,
		DisconnectReason.forbidden,
		DisconnectReason.connectionReplaced,
		DisconnectReason.multideviceMismatch,
		DisconnectReason.badSession
	])('does not reconnect after terminal reason %s', statusCode => {
		expect(createReconnectPolicy(config, true)(context({ statusCode }))).toBe(false)
	})

	it('reconnects immediately when Baileys requires restart', () => {
		expect(createReconnectPolicy(config, true)(context({ statusCode: DisconnectReason.restartRequired }))).toBe(0)
	})

	it('does not reconnect after local shutdown or before pairing', () => {
		const policy = createReconnectPolicy(config, true)
		expect(policy(context({ initiatedBy: 'local' }))).toBe(false)
		expect(policy(context({ isLoggedIn: false }))).toBe(false)
	})

	it('honors disabled automatic reconnection', () => {
		expect(createReconnectPolicy(config, false)(context())).toBe(false)
	})
})
