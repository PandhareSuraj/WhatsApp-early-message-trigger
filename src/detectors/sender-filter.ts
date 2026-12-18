import type { WAMessageKey } from 'baileys'
import { normalizePhoneNumber } from '../config.js'

export interface LidMappingResolver {
	getPNForLID(lid: string): Promise<string | null>
}

export interface SenderFilterOptions {
	targetNumber: string
	allowGroups?: boolean
	allowBroadcasts?: boolean
}

export interface VerifiedSender {
	normalizedNumber: string
	pnJid: string
	originalJid: string
}

const userFromJid = (jid: string): string | undefined => {
	const separator = jid.indexOf('@')
	if (separator <= 0) return undefined
	return jid.slice(0, separator).split(':')[0]
}

const serverFromJid = (jid: string): string | undefined => jid.split('@')[1]

const isGroup = (jid: string): boolean => serverFromJid(jid) === 'g.us'
const isBroadcast = (jid: string): boolean => serverFromJid(jid) === 'broadcast'
const isPn = (jid: string): boolean => serverFromJid(jid) === 's.whatsapp.net'
const isLid = (jid: string): boolean => serverFromJid(jid) === 'lid'

export class SenderFilter {
	readonly #targetNumber: string
	readonly #targetJid: string
	readonly #allowGroups: boolean
	readonly #allowBroadcasts: boolean
	readonly #lidMapping: LidMappingResolver

	constructor(options: SenderFilterOptions, lidMapping: LidMappingResolver) {
		this.#targetNumber = normalizePhoneNumber(options.targetNumber)
		this.#targetJid = `${this.#targetNumber}@s.whatsapp.net`
		this.#allowGroups = options.allowGroups ?? false
		this.#allowBroadcasts = options.allowBroadcasts ?? false
		this.#lidMapping = lidMapping
	}

	async verify(key: WAMessageKey): Promise<VerifiedSender | undefined> {
		if (key.fromMe || !key.remoteJid) return undefined

		const chatJid = key.remoteJid
		if (isGroup(chatJid)) {
			if (!this.#allowGroups || !key.participant) return undefined
			return this.#verifyJid(key.participant)
		}

		if (isBroadcast(chatJid)) {
			if (!this.#allowBroadcasts || !key.participant) return undefined
			return this.#verifyJid(key.participant)
		}

		return this.#verifyJid(chatJid)
	}

	async #verifyJid(jid: string): Promise<VerifiedSender | undefined> {
		if (isPn(jid)) {
			const user = userFromJid(jid)
			if (user !== this.#targetNumber) return undefined
			return { normalizedNumber: this.#targetNumber, pnJid: this.#targetJid, originalJid: jid }
		}

		if (!isLid(jid)) return undefined
		const resolvedPn = await this.#lidMapping.getPNForLID(jid)
		if (!resolvedPn || !isPn(resolvedPn) || userFromJid(resolvedPn) !== this.#targetNumber) return undefined
		return { normalizedNumber: this.#targetNumber, pnJid: this.#targetJid, originalJid: jid }
	}
}
