import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export class TextTrigger implements TriggerAction {
	readonly name = 'text'
	readonly #text: string
	readonly #write: (text: string) => void

	constructor(text: string, write: (text: string) => void = text => process.stdout.write(`${text}\n`)) {
		this.#text = text
		this.#write = write
	}

	execute(_event: DetectionEvent): void {
		this.#write(this.#text)
	}
}
