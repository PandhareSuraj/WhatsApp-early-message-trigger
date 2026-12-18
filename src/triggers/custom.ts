import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export class CustomFunctionTrigger implements TriggerAction {
	readonly name = 'custom'
	readonly #handler: (event: DetectionEvent) => void | Promise<void>

	constructor(handler: (event: DetectionEvent) => void | Promise<void>) {
		this.#handler = handler
	}

	execute(event: DetectionEvent): void | Promise<void> {
		return this.#handler(event)
	}
}
