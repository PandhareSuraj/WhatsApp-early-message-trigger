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
	it('attaches the detector before opening a linked-device connection', async () => {
		const { connection, socket } = makeFixture()
		const attach = vi.fn(async (created: ManagedSocket) => {
			expect(created).toBe(socket)
			expect(socket.connect).not.toHaveBeenCalled()
		})
		await connection.start(attach)
		expect(attach).toHaveBeenCalledOnce()
		expect(socket.connect).toHaveBeenCalledOnce()
		await connection.stop()
	})

	it('can cancel while credentials are loading without opening a socket', async () => {
		const { connection, socket } = makeFixture()
		const pending = connection.start()
		await connection.stop()
		await expect(pending).rejects.toThrow('Monitoring stopped')
		expect(socket.connect).not.toHaveBeenCalled()
	})

	it('can cancel before pairing finishes and removes the connection listeners', async () => {
		const { connection, socket, ev } = makeFixture()
		vi.mocked(socket.connect).mockImplementation(() => new Promise<void>((_resolve, reject) => {
			vi.mocked(socket.disconnect).mockImplementation(async () => reject(new Error('Cancelled')))
		}))
		const pending = expect(connection.start()).rejects.toThrow('Cancelled')
		await vi.waitFor(() => expect(socket.connect).toHaveBeenCalledOnce())
		await connection.stop()
		await pending
		expect(ev.listenerCount('connection.update')).toBe(0)
		expect(connection.status).toBe('stopped')
	})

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
		const onStatus = vi.fn()
		fixture.connection.on('status', onStatus)
		await fixture.connection.start()
		fixture.ev.emit('connection.update', { connection: 'open' })
		expect(fixture.connection.status).toBe('open')
		const error = Object.assign(new Error('logged out'), { output: { statusCode: 401 } })
		fixture.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error, date: new Date() } })
		expect(fixture.connection.status).toBe('logged-out')
		expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ statusCode: 401 }))
	})

	it('forwards a fresh pairing QR and distinguishes a replaced connection from a revoked login', async () => {
		const ev = new FakeEvents()
		const showQr = vi.fn()
		const connection = new WhatsAppConnection(config, 'unused', {
			showQr,
			authLoader: async () => ({ state: {} as AuthenticationState, saveCreds: async () => undefined }),
			socketFactory: () => ({ ev, connect: async () => undefined, disconnect: async () => undefined,
				destroy: async () => undefined, logout: async () => undefined })
		})
		const onStatus = vi.fn()
		connection.on('status', onStatus)
		await connection.start()
		ev.emit('connection.update', { qr: 'synthetic' })
		expect(showQr).toHaveBeenCalledWith('synthetic')
		ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { statusCode: 440 }, date: new Date() } })
		expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ statusCode: 440 }))
		await connection.stop()
		ev.emit('connection.update', { qr: 'late' })
		expect(showQr).toHaveBeenCalledTimes(1)
	})
})
