import { isRealMessage, type BaileysEventMap } from 'baileys'
import type { DetectionEvent } from '../core/types.js'
import { BoundedDeduplicationCache } from './deduplication.js'
import { SenderFilter } from './sender-filter.js'

export interface StandardEventSource {
	on(event: 'messages.upsert', listener: (event: BaileysEventMap['messages.upsert']) => void): unknown
	off(event: 'messages.upsert', listener: (event: BaileysEventMap['messages.upsert']) => void): unknown
}

export interface StandardDetectorOptions {
	requireIncomingContent?: boolean
	senderFilter: SenderFilter
	deduplication: BoundedDeduplicationCache
	onDetection: (event: DetectionEvent) => void
	onError?: (error: Error) => void
	clock?: () => bigint
}

export class StandardDetector {
	readonly #source: StandardEventSource
	readonly #senderFilter: SenderFilter
	readonly #deduplication: BoundedDeduplicationCache
	readonly #onDetection: (event: DetectionEvent) => void
	readonly #onError: (error: Error) => void
	readonly #clock: () => bigint
	#started = false
	#generation = 0
	readonly #requireIncomingContent: boolean

	constructor(source: StandardEventSource, options: StandardDetectorOptions) {
		this.#source = source
		this.#requireIncomingContent = options.requireIncomingContent ?? false
		this.#senderFilter = options.senderFilter
		this.#deduplication = options.deduplication
		this.#onDetection = options.onDetection
		this.#onError = options.onError ?? (() => undefined)
		this.#clock = options.clock ?? process.hrtime.bigint
	}

	start(): void {
		if (this.#started) return
		this.#started = true
		this.#source.on('messages.upsert', this.#handleUpsert)
	}

	stop(): void {
		if (!this.#started) return
		this.#started = false
		this.#generation++
		this.#source.off('messages.upsert', this.#handleUpsert)
	}

	readonly #handleUpsert = (upsert: BaileysEventMap['messages.upsert']): void => {
		const t5 = this.#clock()
		if (upsert.type !== 'notify') return
		if (this.#requireIncomingContent && upsert.requestId) return
		for (const message of upsert.messages) {
			if (this.#requireIncomingContent && (message.key.fromMe !== false || message.messageStubType ||
				!message.message || !isRealMessage(message))) continue
			void this.#classify(message.key, t5).catch(error => {
				this.#onError(error instanceof Error ? error : new Error('Standard detector failed'))
			})
		}
	}

	async #classify(key: BaileysEventMap['messages.upsert']['messages'][number]['key'], t5: bigint): Promise<void> {
		if (!key.id || key.fromMe) return
		const generation = this.#generation
		const sender = await this.#senderFilter.verify(key)
		if (!sender || generation !== this.#generation || !this.#started) return
		const t2 = this.#clock()
		if (!this.#deduplication.checkAndAdd(`${sender.pnJid}:${key.id}`)) return

		this.#onDetection({
			messageId: key.id,
			verifiedSender: sender.pnJid,
			detectionMode: 'standard',
			receivedAt: t5,
			detectedAt: t2,
			timestamps: { t2SenderVerified: t2, t5StandardEvent: t5 }
		})
	}
}
