import { EventEmitter } from 'node:events'
import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export class LocalEventTrigger implements TriggerAction {
	readonly name = 'local-event'
	readonly emitter = new EventEmitter<{ trigger: [DetectionEvent] }>()

	execute(event: DetectionEvent): void {
		this.emitter.emit('trigger', event)
	}
}
