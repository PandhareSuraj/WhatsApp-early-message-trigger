import type { WASocket } from 'baileys'
import type { AppConfig } from '../config.js'
import type { DetectionEvent } from './types.js'
import { BoundedDeduplicationCache } from '../detectors/deduplication.js'
import { SenderFilter } from '../detectors/sender-filter.js'
import { StandardDetector } from '../detectors/standard.js'
import { TriggerEngine } from '../triggers/trigger-engine.js'

export class WhatsAppTriggerEngine {
	readonly #config: AppConfig
	readonly #triggerEngine: TriggerEngine
	readonly #onDetection: (event: DetectionEvent) => void
	#detector: StandardDetector | undefined

	constructor(config: AppConfig, triggerEngine: TriggerEngine, onDetection: (event: DetectionEvent) => void = () => undefined) {
		this.#config = config
		this.#triggerEngine = triggerEngine
		this.#onDetection = onDetection
	}

	async start(socket: WASocket): Promise<void> {
		if (this.#detector) return
		await this.#triggerEngine.prepare()

		const click = this.#config.trigger.type === 'click'
		const senderFilter = new SenderFilter(
			{
				targetNumber: this.#config.whatsapp.targetNumber,
				allowGroups: !click && this.#config.detection.allowGroups,
				allowBroadcasts: !click && this.#config.detection.allowBroadcasts
			},
			socket.signalRepository.lidMapping
		)
		const deduplication = new BoundedDeduplicationCache({
			ttlMs: this.#config.detection.duplicateTtlMs,
			maxEntries: this.#config.detection.duplicateMaxEntries
		})

		this.#detector = new StandardDetector(socket.ev, {
			requireIncomingContent: click,
			senderFilter,
			deduplication,
			onDetection: event => {
				this.#onDetection(event)
				this.#triggerEngine.dispatch(event)
			}
		})
		this.#detector.start()
	}

	async stop(): Promise<void> {
		this.#detector?.stop()
		this.#detector = undefined
		await this.#triggerEngine.dispose()
	}
}
