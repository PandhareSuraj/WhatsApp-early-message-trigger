import { EventEmitter } from 'node:events'
import type { DetectionEvent, TriggerResult } from './types.js'

export interface EngineEventMap {
	detection: [DetectionEvent]
	trigger: [DetectionEvent, TriggerResult]
	error: [Error]
}

export class EngineEvents extends EventEmitter<EngineEventMap> {}
