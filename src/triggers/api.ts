import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export class ApiTrigger implements TriggerAction {
	readonly name = 'api'
	readonly #endpoint: URL
	readonly #fetch: typeof fetch
	readonly #onError: (error: Error) => void

	constructor(endpoint: string, options: { fetch?: typeof fetch; onError?: (error: Error) => void } = {}) {
		this.#endpoint = new URL(endpoint)
		if (!['https:', 'http:'].includes(this.#endpoint.protocol)) throw new Error('API endpoint must use HTTP or HTTPS')
		this.#fetch = options.fetch ?? fetch
		this.#onError = options.onError ?? (() => undefined)
	}

	execute(event: DetectionEvent): void {
		const body = JSON.stringify({
			messageId: event.messageId,
			verifiedSender: event.verifiedSender,
			detectionMode: event.detectionMode
		})
		void this.#fetch(this.#endpoint, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body,
			signal: AbortSignal.timeout(5000)
		}).catch(error => this.#onError(error instanceof Error ? error : new Error('API trigger failed')))
	}
}
