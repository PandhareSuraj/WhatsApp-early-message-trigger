import notifier from 'node-notifier'
import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export interface ToastNotifier {
	notify(options: { title: string; message: string; wait: boolean }, callback?: (error?: Error | null) => void): void
}

export class WindowsToastTrigger implements TriggerAction {
	readonly name = 'windows-toast'
	readonly #text: string
	readonly #notifier: ToastNotifier
	readonly #onError: (error: Error) => void

	constructor(text: string, options: { notifier?: ToastNotifier; onError?: (error: Error) => void } = {}) {
		this.#text = text
		this.#notifier = options.notifier ?? notifier
		this.#onError = options.onError ?? (() => undefined)
	}

	execute(_event: DetectionEvent): void {
		this.#notifier.notify(
			{ title: 'WhatsApp Trigger Engine', message: this.#text, wait: false },
			error => {
				if (error) this.#onError(error)
			}
		)
	}
}
