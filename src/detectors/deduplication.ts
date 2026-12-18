export interface DeduplicationOptions {
	ttlMs: number
	maxEntries: number
	now?: () => number
}

export class BoundedDeduplicationCache {
	readonly #ttlMs: number
	readonly #maxEntries: number
	readonly #now: () => number
	readonly #entries = new Map<string, number>()

	constructor(options: DeduplicationOptions) {
		this.#ttlMs = options.ttlMs
		this.#maxEntries = options.maxEntries
		this.#now = options.now ?? Date.now
	}

	get size(): number {
		return this.#entries.size
	}

	checkAndAdd(key: string): boolean {
		const now = this.#now()
		const expiresAt = this.#entries.get(key)
		if (expiresAt !== undefined && expiresAt > now) return false

		if (expiresAt !== undefined) this.#entries.delete(key)
		this.#entries.set(key, now + this.#ttlMs)
		this.#prune(now)
		return true
	}

	clear(): void {
		this.#entries.clear()
	}

	#prune(now: number): void {
		for (const [key, expiry] of this.#entries) {
			if (expiry > now && this.#entries.size <= this.#maxEntries) break
			this.#entries.delete(key)
		}

		while (this.#entries.size > this.#maxEntries) {
			const oldest = this.#entries.keys().next().value as string | undefined
			if (oldest === undefined) break
			this.#entries.delete(oldest)
		}
	}
}
