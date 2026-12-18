import type { DetectionEvent } from '../src/core/types.js'
import { describe, expect, it, vi } from 'vitest'
import { TriggerEngine, type TriggerAction } from '../src/triggers/trigger-engine.js'

const event = (): DetectionEvent => ({
	messageId: 'one',
	verifiedSender: '12025550123@s.whatsapp.net',
	detectionMode: 'standard',
	receivedAt: 1n,
	detectedAt: 2n,
	timestamps: { t2SenderVerified: 2n }
})

describe('trigger engine', () => {
	it('captures dispatch/action time before executing', () => {
		let observed: DetectionEvent | undefined
		const action: TriggerAction = {
			name: 'test',
			execute: value => {
				observed = value
			}
		}
		const engine = new TriggerEngine(action, { clock: () => 10n })
		engine.dispatch(event())
		expect(observed?.timestamps).toMatchObject({ t3TriggerDispatch: 10n, t4ActionStart: 10n })
	})

	it('contains synchronous action failures', () => {
		const result = vi.fn()
		const engine = new TriggerEngine(
			{ name: 'broken', execute: () => { throw new Error('failure') } },
			{ onResult: result }
		)
		expect(() => engine.dispatch(event())).not.toThrow()
		expect(result.mock.calls[0]?.[1].error?.message).toBe('failure')
	})
})
