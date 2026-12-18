import { EventEmitter } from 'node:events'
import type { BaileysEventMap } from 'baileys'
import { describe, expect, it, vi } from 'vitest'
import { BoundedDeduplicationCache } from '../src/detectors/deduplication.js'
import { SenderFilter } from '../src/detectors/sender-filter.js'
import { StandardDetector } from '../src/detectors/standard.js'

class Source extends EventEmitter {
	on(event: 'messages.upsert', listener: (value: BaileysEventMap['messages.upsert']) => void): this
	on(event: string, listener: (...args: any[]) => void): this {
		return super.on(event, listener)
	}
	off(event: 'messages.upsert', listener: (value: BaileysEventMap['messages.upsert']) => void): this
	off(event: string, listener: (...args: any[]) => void): this {
		return super.off(event, listener)
	}
}

const flush = () => new Promise(resolve => setImmediate(resolve))
const target = '12025550123'

describe('standard detector', () => {
	const fixture = () => {
		const source = new Source()
		const detected = vi.fn()
		const filter = new SenderFilter({ targetNumber: target }, { getPNForLID: async () => null })
		const detector = new StandardDetector(source, {
			senderFilter: filter,
			deduplication: new BoundedDeduplicationCache({ ttlMs: 1000, maxEntries: 10 }),
			onDetection: detected
		})
		detector.start()
		return { source, detector, detected }
	}

	it('detects a new incoming target message', async () => {
		const { source, detected } = fixture()
		source.emit('messages.upsert', {
			type: 'notify',
			messages: [{ key: { id: 'one', fromMe: false, remoteJid: `${target}@s.whatsapp.net` } }]
		})
		await flush()
		expect(detected).toHaveBeenCalledOnce()
		expect(detected.mock.calls[0]?.[0]).toMatchObject({ messageId: 'one', detectionMode: 'standard' })
	})

	it.each(['append', 'notify'] as const)('rejects history/outgoing as appropriate for %s', async type => {
		const { source, detected } = fixture()
		source.emit('messages.upsert', {
			type,
			messages: [{ key: { id: 'one', fromMe: type === 'notify', remoteJid: `${target}@s.whatsapp.net` } }]
		})
		await flush()
		expect(detected).not.toHaveBeenCalled()
	})

	it('deduplicates simultaneous detector events', async () => {
		const { source, detected } = fixture()
		const event = {
			type: 'notify' as const,
			messages: [{ key: { id: 'same', fromMe: false, remoteJid: `${target}@s.whatsapp.net` } }]
		}
		source.emit('messages.upsert', event)
		source.emit('messages.upsert', event)
		await flush()
		expect(detected).toHaveBeenCalledOnce()
	})

	it('handles multiple incoming messages and removes its listener', async () => {
		const { source, detector, detected } = fixture()
		source.emit('messages.upsert', {
			type: 'notify',
			messages: ['a', 'b'].map(id => ({ key: { id, fromMe: false, remoteJid: `${target}@s.whatsapp.net` } }))
		})
		await flush()
		expect(detected).toHaveBeenCalledTimes(2)
		detector.stop()
		expect(source.listenerCount('messages.upsert')).toBe(0)
	})
})
