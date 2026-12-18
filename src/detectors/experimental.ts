import type { DetectionMode } from '../core/types.js'

export interface ExperimentalCapability {
	available: boolean
	reason: string
	pinnedBaileysCommit: string
}

export const EXPERIMENTAL_CAPABILITY: ExperimentalCapability = {
	available: false,
	reason:
		'Baileys 7.2.4 has no supported post-decryption/pre-upsert event; the candidate patch requires authorized parity testing before activation.',
	pinnedBaileysCommit: 'e3e205501c4f74157332651ea75fa6b7a195c549'
}

export interface DetectionModeResolution {
	requested: DetectionMode
	active: DetectionMode
	fallbackReason?: string
}

export const resolveDetectionMode = (
	requested: DetectionMode,
	capability: ExperimentalCapability = EXPERIMENTAL_CAPABILITY
): DetectionModeResolution => {
	if (requested === 'standard' || capability.available) return { requested, active: requested }
	return { requested, active: 'standard', fallbackReason: capability.reason }
}
