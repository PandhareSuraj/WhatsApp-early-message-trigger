export interface LatencySummary {
	count: number
	minimumMs: number
	averageMs: number
	medianMs: number
	p95Ms: number
	p99Ms: number
	maximumMs: number
}

const percentile = (sorted: readonly number[], percentage: number): number => {
	if (sorted.length === 0) return Number.NaN
	const index = Math.max(0, Math.ceil(percentage * sorted.length) - 1)
	return sorted[index]!
}

export const summarizeLatencies = (values: readonly number[]): LatencySummary | undefined => {
	const finite = values.filter(Number.isFinite)
	if (finite.length === 0) return undefined
	const sorted = [...finite].sort((a, b) => a - b)
	const total = sorted.reduce((sum, value) => sum + value, 0)
	return {
		count: sorted.length,
		minimumMs: sorted[0]!,
		averageMs: total / sorted.length,
		medianMs:
			sorted.length % 2 === 0
				? (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2
				: sorted[Math.floor(sorted.length / 2)]!,
		p95Ms: percentile(sorted, 0.95),
		p99Ms: percentile(sorted, 0.99),
		maximumMs: sorted.at(-1)!
	}
}
