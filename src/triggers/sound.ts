import { readFile, stat } from 'node:fs/promises'
import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export class SoundTrigger implements TriggerAction {
	readonly name = 'sound'
	readonly #path: string
	readonly #play: (audio: Uint8Array, event: DetectionEvent) => void
	#audio: Uint8Array | undefined

	constructor(path: string, play: (audio: Uint8Array, event: DetectionEvent) => void) {
		this.#path = path
		this.#play = play
	}

	async prepare(): Promise<void> {
		const metadata = await stat(this.#path)
		if (!metadata.isFile() || metadata.size === 0) throw new Error(`Sound is missing or empty: ${this.#path}`)
		this.#audio = await readFile(this.#path)
	}

	execute(event: DetectionEvent): void {
		if (!this.#audio) throw new Error('Sound trigger was not prepared')
		this.#play(this.#audio, event)
	}
}
