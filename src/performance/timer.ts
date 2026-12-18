export type MonotonicClock = () => bigint

export const monotonicNow: MonotonicClock = process.hrtime.bigint

export const nanosecondsToMilliseconds = (nanoseconds: bigint): number => Number(nanoseconds) / 1_000_000

export const durationNanoseconds = (start: bigint | undefined, end: bigint | undefined): bigint | undefined => {
	if (start === undefined || end === undefined || end < start) return undefined
	return end - start
}
