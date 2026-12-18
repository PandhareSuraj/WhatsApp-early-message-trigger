import { EventEmitter } from 'node:events'
import type { AuthenticationState, ConnectionState } from 'baileys'
import { describe, expect, it, vi } from 'vitest'
import { WhatsAppConnection, type ManagedSocket } from '../src/whatsapp/connection.js'

class FakeEvents extends EventEmitter {
	override on(event: 'connection.update', listener: (update: Partial<ConnectionState>) => void): this
	override on(event: 'creds.update', listener: () => void): this
	override on(event: string, listener: (...args: any[]) => void): this {
		return super.on(event, listener)
	}

	override off(event: 'connection.update', listener: (update: Partial<ConnectionState>) => void): this
	override off(event: 'creds.update', listener: () => void): this
	override off(event: string, listener: (...args: any[]) => void): this {
		return super.off(event, listener)
	}
}

const config = {
	whatsapp: { targetNumber: '12025550123', authDirectory: 'auth', autoReconnect: true },
	detection: {
		mode: 'standard' as const,
		ignoreOutgoing: true as const,
		ignoreHistory: true as const,
		preventDuplicates: true,
		duplicateTtlMs: 600_000,
		duplicateMaxEntries: 10_000,
		allowGroups: false,
		allowBroadcasts: false
	},
	trigger: {
		type: 'text' as const,
		text: 'MESSAGE DETECTED',
		imagePath: 'assets/trigger.png',
		soundPath: 'assets/trigger.wav',
		maxImageBytes: 1024,
		popupDurationMs: 3000
	},
	performance: { enabled: true, exportCsv: true, logDirectory: 'logs' },
	reconnect: { initialDelayMs: 1000, maxDelayMs: 30_000, multiplier: 2, jitterRatio: 0.2 }
}

const makeFixture = () => {
	const ev = new FakeEvents()
	const socket: ManagedSocket = {
		ev,
		connect: vi.fn(async () => undefined),
		disconnect: vi.fn(async () => undefined),
		destroy: vi.fn(async () => undefined),
		logout: vi.fn(async () => undefined)
	}
	const saveCreds = vi.fn(async () => undefined)
	const connection = new WhatsAppConnection(config, 'C:\\project', {
		authLoader: async () => ({ state: {} as AuthenticationState, saveCreds }),
		socketFactory: () => socket,
		showQr: vi.fn()
	})
	connection.on('error', () => undefined)
	return { connection, ev, socket, saveCreds }
}

describe('WhatsApp connection lifecycle', () => {
	it('creates one socket and avoids duplicate listeners on repeated start', async () => {
		const fixture = makeFixture()
		expect(await fixture.connection.start()).toBe(await fixture.connection.start())
		expect(fixture.socket.connect).toHaveBeenCalledTimes(1)
		expect(fixture.ev.listenerCount('connection.update')).toBe(1)
		expect(fixture.ev.listenerCount('creds.update')).toBe(1)
	})

	it('serializes credential persistence and removes listeners on stop', async () => {
		const fixture = makeFixture()
		await fixture.connection.start()
		fixture.ev.emit('creds.update')
		fixture.ev.emit('creds.update')
		await fixture.connection.stop()
		expect(fixture.saveCreds).toHaveBeenCalledTimes(2)
		expect(fixture.ev.listenerCount('connection.update')).toBe(0)
		expect(fixture.socket.disconnect).toHaveBeenCalledOnce()
		expect(fixture.socket.destroy).toHaveBeenCalledOnce()
	})

	it('tracks open state and terminal logout state', async () => {
		const fixture = makeFixture()
		await fixture.connection.start()
		fixture.ev.emit('connection.update', { connection: 'open' })
		expect(fixture.connection.status).toBe('open')
		const error = Object.assign(new Error('logged out'), { output: { statusCode: 401 } })
		fixture.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error, date: new Date() } })
		expect(fixture.connection.status).toBe('logged-out')
	})
})
