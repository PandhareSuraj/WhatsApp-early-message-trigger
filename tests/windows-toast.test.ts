import { describe, expect, it, vi } from 'vitest'
import { WindowsToastTrigger } from '../src/triggers/windows-toast.js'

describe('Windows toast trigger', () => {
	it('dispatches a non-waiting native notification', () => {
		const notify = vi.fn()
		const action = new WindowsToastTrigger('MESSAGE DETECTED', { notifier: { notify } })
		action.execute({
			messageId: 'one',
			verifiedSender: '12025550123@s.whatsapp.net',
			detectionMode: 'standard',
			receivedAt: 1n,
			detectedAt: 2n,
			timestamps: { t2SenderVerified: 2n }
		})
		expect(notify).toHaveBeenCalledWith(
			{ title: 'WhatsApp Trigger Engine', message: 'MESSAGE DETECTED', wait: false },
			expect.any(Function)
		)
	})
})
