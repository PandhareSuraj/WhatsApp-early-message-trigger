import type { DetectionEvent, TriggerResult } from '../core/types.js'

export interface TriggerAction {
	readonly name: string
	prepare?(): Promise<void>
	execute(event: DetectionEvent): void | Promise<void>
	dispose?(): void | Promise<void>
}

export class TriggerEngine {
	readonly #action: TriggerAction
	readonly #clock: () => bigint
	readonly #onResult: (event: DetectionEvent, result: TriggerResult) => void

	constructor(
		action: TriggerAction,
		options: { clock?: () => bigint; onResult?: (event: DetectionEvent, result: TriggerResult) => void } = {}
	) {
		this.#action = action
		this.#clock = options.clock ?? process.hrtime.bigint
		this.#onResult = options.onResult ?? (() => undefined)
	}

	prepare(): Promise<void> {
		return this.#action.prepare?.() ?? Promise.resolve()
	}

	dispatch(event: DetectionEvent): void {
		const startedAt = this.#clock()
		event.timestamps.t3TriggerDispatch ??= startedAt
		event.timestamps.t4ActionStart = startedAt
		try {
			const pending = this.#action.execute(event)
			if (pending instanceof Promise) {
				void pending.then(
					() => this.#onResult(event, { action: this.#action.name, startedAt, completedAt: this.#clock() }),
					error =>
						this.#onResult(event, {
							action: this.#action.name,
							startedAt,
							completedAt: this.#clock(),
							error: error instanceof Error ? error : new Error('Trigger action failed')
						})
				)
			} else {
				this.#onResult(event, { action: this.#action.name, startedAt, completedAt: this.#clock() })
			}
		} catch (error) {
			this.#onResult(event, {
				action: this.#action.name,
				startedAt,
				completedAt: this.#clock(),
				error: error instanceof Error ? error : new Error('Trigger action failed')
			})
		}
	}

	dispose(): Promise<void> {
		return Promise.resolve(this.#action.dispose?.()).then(() => undefined)
	}
}
