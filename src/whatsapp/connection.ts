import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { makeWASocket, type AuthenticationState, type ConnectionState, type WASocket } from 'baileys'
import { pino } from 'pino'
import qrcode from 'qrcode-terminal'
import type { AppConfig } from '../config.js'
import { resolveConfigPath } from '../config.js'
import { loadAuthentication, type PersistentAuthState } from './authentication.js'
import { createReconnectPolicy, isTerminalDisconnect } from './reconnect.js'

export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'logged-out' | 'stopped'

export interface ConnectionStatusEvent {
	status: ConnectionStatus
	timestamp: bigint
	error?: Error
	statusCode?: number
}

interface SocketEvents {
	on(event: 'connection.update', listener: (update: Partial<ConnectionState>) => void): unknown
	off(event: 'connection.update', listener: (update: Partial<ConnectionState>) => void): unknown
	on(event: 'creds.update', listener: () => void): unknown
	off(event: 'creds.update', listener: () => void): unknown
}

export interface ManagedSocket extends Pick<WASocket, 'connect' | 'disconnect' | 'destroy' | 'logout'> {
	ev: SocketEvents
}

export type SocketFactory = (options: {
	auth: AuthenticationState
	autoConnect: false
	reconnect: ReturnType<typeof createReconnectPolicy>
}) => ManagedSocket

export type AuthLoader = (directory: string) => Promise<PersistentAuthState>

const statusCodeFromError = (error: unknown): number | undefined => {
	if (!error || typeof error !== 'object') return undefined
	if ('output' in error) {
		const output = (error as { output?: { statusCode?: unknown } }).output
		if (typeof output?.statusCode === 'number') return output.statusCode
	}

	if ('statusCode' in error && typeof (error as { statusCode?: unknown }).statusCode === 'number') {
		return (error as { statusCode: number }).statusCode
	}

	return undefined
}

const asError = (value: unknown): Error | undefined => (value instanceof Error ? value : undefined)

export class WhatsAppConnection extends EventEmitter {
	#socket: ManagedSocket | undefined
	#auth: PersistentAuthState | undefined
	#status: ConnectionStatus = 'idle'
	#stopping = false
	#saveQueue: Promise<void> = Promise.resolve()

	readonly #config: AppConfig
	readonly #baseDirectory: string
	readonly #socketFactory: SocketFactory
	readonly #authLoader: AuthLoader
	readonly #showQr: (value: string) => void

	constructor(
		config: AppConfig,
		baseDirectory: string,
		dependencies: {
			socketFactory?: SocketFactory
			authLoader?: AuthLoader
			showQr?: (value: string) => void
		} = {}
	) {
		super()
		this.#config = config
		this.#baseDirectory = baseDirectory
		this.#authLoader = dependencies.authLoader ?? loadAuthentication
		this.#showQr = dependencies.showQr ?? (value => qrcode.generate(value, { small: true }))
		this.#socketFactory =
			dependencies.socketFactory ??
			(options =>
				makeWASocket({
					...options,
					logger: pino({ level: process.env['BAILEYS_LOG_LEVEL'] ?? 'warn' }),
					browser: ['WhatsApp Trigger Engine', 'Chrome', '1.0.0'],
					markOnlineOnConnect: false,
					syncFullHistory: false,
					generateHighQualityLinkPreview: false
				}))
	}

	get status(): ConnectionStatus {
		return this.#status
	}

	get socket(): ManagedSocket | undefined {
		return this.#socket
	}

	async start(beforeConnect?: (socket: ManagedSocket) => Promise<void>): Promise<ManagedSocket> {
		if (this.#socket) return this.#socket

		this.#stopping = false
		this.#setStatus('connecting')
		const authDirectory = resolveConfigPath(this.#baseDirectory, this.#config.whatsapp.authDirectory)
		const auth = await this.#authLoader(authDirectory)
		if (this.#stopping) throw new Error('Monitoring stopped during startup')
		this.#auth = auth
		const reconnect = createReconnectPolicy(this.#config.reconnect, this.#config.whatsapp.autoReconnect)
		const socket = this.#socketFactory({ auth: this.#auth.state, autoConnect: false, reconnect })
		this.#socket = socket
		socket.ev.on('creds.update', this.#handleCredsUpdate)
		socket.ev.on('connection.update', this.#handleConnectionUpdate)
		// Baileys resolves connect() only after login. Attach the detector first.
		if (beforeConnect) await beforeConnect(socket)
		if (this.#stopping || this.#socket !== socket) throw new Error('Monitoring stopped during startup')
		await socket.connect()
		return socket
	}

	async stop(): Promise<void> {
		this.#stopping = true
		const socket = this.#socket
		if (!socket) {
			this.#setStatus('stopped')
			return
		}

		this.#removeListeners(socket)
		await socket.disconnect().catch(() => undefined)
		await socket.destroy().catch(() => undefined)
		await this.#saveQueue
		this.#socket = undefined
		this.#auth = undefined
		this.#setStatus('stopped')
	}

	async logout(): Promise<void> {
		const socket = this.#socket
		if (!socket) return
		this.#stopping = true
		this.#removeListeners(socket)
		await socket.logout()
		await socket.destroy().catch(() => undefined)
		await this.#saveQueue
		this.#socket = undefined
		this.#auth = undefined
		this.#setStatus('logged-out')
	}

	readonly #handleCredsUpdate = (): void => {
		const saveCreds = this.#auth?.saveCreds
		if (!saveCreds) return
		this.#saveQueue = this.#saveQueue.then(saveCreds, saveCreds).catch(error => {
			this.emit('error', asError(error) ?? new Error('Failed to persist WhatsApp credentials'))
		})
	}

	readonly #handleConnectionUpdate = (update: Partial<ConnectionState>): void => {
		if (update.qr) this.#showQr(update.qr)
		if (update.connection === 'connecting') this.#setStatus('connecting')
		if (update.connection === 'open') this.#setStatus('open')
		if (update.connection !== 'close') return

		const error = update.lastDisconnect?.error
		const statusCode = statusCodeFromError(error)
		if (!this.#stopping && isTerminalDisconnect(statusCode)) {
			this.#setStatus('logged-out', asError(error), statusCode)
		} else if (!this.#stopping) {
			this.#setStatus('closed', asError(error))
		}
	}

	#removeListeners(socket: ManagedSocket): void {
		socket.ev.off('creds.update', this.#handleCredsUpdate)
		socket.ev.off('connection.update', this.#handleConnectionUpdate)
	}

	#setStatus(status: ConnectionStatus, error?: Error, statusCode?: number): void {
		this.#status = status
		const event: ConnectionStatusEvent = error
			? { status, timestamp: process.hrtime.bigint(), error }
			: { status, timestamp: process.hrtime.bigint() }
		if (statusCode !== undefined) event.statusCode = statusCode
		this.emit('status', event)
	}
}

export const defaultAuthDirectory = (baseDirectory: string): string => resolve(baseDirectory, 'auth')
