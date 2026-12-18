import { DisconnectReason, type ReconnectContext, type ReconnectPolicy } from 'baileys'
import type { AppConfig } from '../config.js'

const TERMINAL_REASONS = new Set<number>([
	DisconnectReason.loggedOut,
	DisconnectReason.forbidden,
	DisconnectReason.connectionReplaced,
	DisconnectReason.multideviceMismatch,
	DisconnectReason.badSession
])

export type RandomSource = () => number

export const createReconnectPolicy = (
	config: AppConfig['reconnect'],
	enabled: boolean,
	random: RandomSource = Math.random
): ReconnectPolicy => {
	return ({ statusCode, initiatedBy, attempt, isLoggedIn }: ReconnectContext): number | false => {
		if (!enabled || initiatedBy === 'local') return false
		if (statusCode !== undefined && TERMINAL_REASONS.has(statusCode)) return false
		if (statusCode === DisconnectReason.restartRequired) return 0
		if (!isLoggedIn) return false

		const exponent = Math.max(0, attempt - 1)
		const base = Math.min(config.maxDelayMs, config.initialDelayMs * config.multiplier ** exponent)
		const spread = base * config.jitterRatio
		const jittered = base - spread + random() * spread * 2
		return Math.max(0, Math.round(Math.min(config.maxDelayMs, jittered)))
	}
}

export const isTerminalDisconnect = (statusCode: number | undefined): boolean =>
	statusCode !== undefined && TERMINAL_REASONS.has(statusCode)
