import { EventEmitter } from 'node:events'
import { setImmediate as settle } from 'node:timers/promises'
import type { WASocket } from 'baileys'
import { describe, expect, it, vi } from 'vitest'
import { configSchema, loadConfig } from '../src/config.js'
import { WhatsAppTriggerEngine } from '../src/core/engine.js'
import { clickLayout, describeDisplay } from '../src/desktop/popup-position.js'
import { leftClick, inputBytes } from '../src/triggers/click.js'
import { TriggerEngine } from '../src/triggers/trigger-engine.js'

const bounds = { x: 0, y: 0, width: 1536, height: 864 }
const display = { id: 9, bounds, workArea: { ...bounds, height: 820 }, label: 'Test', scaleFactor: 1.25 }
const position = { displayId: 9, x: 1919, y: 1079 }
const desktop = { x: -1600, y: -75, width: 3520, height: 1155 }
function driver() {
	return {
		desktop: vi.fn(() => desktop), checkPoint: vi.fn(),
		send: vi.fn((buffer: Buffer) => buffer.length / inputBytes)
	}
}

describe('Windows click positions', () => {
	it('requires explicit whole coordinates independent of popup position', async () => {
		const { config } = await loadConfig('config.example.json')
		config.trigger.type = 'click'
		config.trigger.popupPosition = position
		expect(configSchema.safeParse(config).success).toBe(false)
		config.trigger.clickPosition = { ...position, x: 0, y: 0 }
		expect(configSchema.parse(config).trigger.clickPosition?.x).toBe(0)
		for (const x of [-1, 0.5, NaN, Infinity]) {
			config.trigger.clickPosition.x = x
			expect(configSchema.safeParse(config).success).toBe(false)
		}
	})
	it('uses all physical pixels, including the taskbar, at 125% scale', () => {
		expect(describeDisplay(display, 9).click).toMatchObject({ minX: 0, minY: 0, maxX: 1919, maxY: 1079 })
		expect(clickLayout([display], position)).toEqual({ display, x: 1919, y: 1079 })
		expect(() => clickLayout([], position)).toThrow('disconnected')
		expect(() => clickLayout([display], { ...position, x: 1920 })).toThrow('inside')
		expect(() => clickLayout([display], { ...position, y: 1080 })).toThrow('inside')
	})
	it.each([[-1600, -75], [-13, 2], [0, 0], [1919, 1079]])('moves to exactly (%i,%i) before left down and up', (x, y) => {
		const mouse = driver()
		const action = new TriggerEngine(leftClick({ x, y }, mouse, () => true))
		action.dispatch(event())
		expect(mouse.send).toHaveBeenCalledTimes(1)
		const packet = mouse.send.mock.calls[0]![0]
		expect(packet.length).toBe(120)
		expect(Math.floor(packet.readInt32LE(8) * desktop.width / 65536) + desktop.x).toBe(x)
		expect(Math.floor(packet.readInt32LE(12) * desktop.height / 65536) + desktop.y).toBe(y)
		expect([20, 60, 100].map(i => packet.readUInt32LE(i))).toEqual([0xc001, 2, 4])
	})
	it('skips disabled, changed, restricted and disposed inputs', async () => {
		const mouse = driver()
		let enabled = false
		const action = leftClick(position, mouse, () => enabled)
		expect(() => action.execute(event())).toThrow('inactive')
		enabled = true
		mouse.desktop.mockReturnValueOnce({ ...desktop, width: 3456 })
		expect(() => action.execute(event())).toThrow('changed')
		mouse.checkPoint.mockImplementationOnce(() => { throw new Error('restricted') })
		expect(() => action.execute(event())).toThrow('restricted')
		await action.dispose?.()
		expect(() => action.execute(event())).toThrow('inactive')
		expect(mouse.send).not.toHaveBeenCalled()
	})
	it('releases a partial down, reports failure and never retries the click', () => {
		const mouse = driver()
		mouse.send.mockReturnValueOnce(2)
		const result = vi.fn()
		new TriggerEngine(leftClick(position, mouse, () => true), { onResult: result }).dispatch(event())
		expect(result.mock.calls[0]![1].error).toBeInstanceOf(Error)
		expect(mouse.send).toHaveBeenCalledTimes(2)
		expect(mouse.send.mock.calls[1]![0].length).toBe(40)
		expect(mouse.send.mock.calls[1]![0].readUInt32LE(20)).toBe(4)
	})
})

function event() {
	return { messageId: 'synthetic', verifiedSender: 'test', detectionMode: 'standard' as const, receivedAt: 1n, detectedAt: 2n, timestamps: { t2SenderVerified: 2n } }
}

describe('verified direct message to click', () => {
	async function fixture() {
		const { config } = await loadConfig('config.example.json')
		config.trigger.type = 'click'
		config.trigger.clickPosition = position
		config.detection.allowGroups = config.detection.allowBroadcasts = true
		const target = config.whatsapp.targetNumber + '@s.whatsapp.net'
		const ev = new EventEmitter()
		const mouse = driver()
		const engine = new WhatsAppTriggerEngine(config, new TriggerEngine(leftClick(position, mouse, () => true)))
		const lidMapping = { getPNForLID: async (jid: string) => jid === '7@lid' ? target : null }
		await engine.start({ ev, signalRepository: { lidMapping } } as unknown as WASocket)
		const incoming = (id: string, remoteJid = target) => ({
			key: { id, remoteJid, fromMe: false }, message: { conversation: 'synthetic' }
		})
		return { engine, ev, mouse, incoming, target }
	}
	it('handles direct PN and resolved LID content exactly once per ID and ignores other notifications', async () => {
		const { ev, engine, mouse, incoming, target } = await fixture()
		ev.emit('messages.upsert', { type: 'append', messages: [incoming('history')] })
		ev.emit('messages.upsert', { type: 'notify', requestId: 'retry', messages: [incoming('retry')] })
		ev.emit('messages.upsert', { type: 'notify', messages: [
			incoming('other', '12999999999@s.whatsapp.net'), incoming('unresolved', '17@lid'),
			{ ...incoming('out'), key: { ...incoming('out').key, fromMe: true } },
			{ ...incoming('unknown'), key: { id: 'unknown', remoteJid: target } },
			{ ...incoming('group'), key: { ...incoming('group', 'group@g.us').key, participant: target } },
			{ ...incoming('status'), key: { ...incoming('status', 'status@broadcast').key, participant: target } },
			{ ...incoming('stub'), messageStubType: 2 }, { key: incoming('empty').key },
			{ ...incoming('protocol'), message: { protocolMessage: {} } },
			{ ...incoming('reaction'), message: { reactionMessage: {} } }
		] })
		await settle()
		expect(mouse.send).not.toHaveBeenCalled()
		ev.emit('messages.upsert', { type: 'notify', messages: [
			incoming('one'), incoming('one'), incoming('one', '7@lid'),
			{ ...incoming('two', '7@lid'), message: { imageMessage: {} } }
		] })
		await settle()
		expect(mouse.send).toHaveBeenCalledTimes(2)
		await engine.stop()
	})
	it('stops a pending identity lookup and ignores all later notifications', async () => {
		const { ev, engine, mouse, incoming } = await fixture()
		ev.emit('messages.upsert', { type: 'notify', messages: [incoming('pending', '7@lid')] })
		await engine.stop()
		ev.emit('messages.upsert', { type: 'notify', messages: [incoming('late')] })
		await settle()
		expect(mouse.send).not.toHaveBeenCalled()
	})
})
