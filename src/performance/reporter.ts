import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DetectionEvent, TriggerResult } from '../core/types.js'
import { summarizeLatencies, type LatencySummary } from './benchmark.js'
import { durationNanoseconds, nanosecondsToMilliseconds } from './timer.js'

export interface PerformanceRow {
	messageId: string
	verifiedSender: string
	detectionMode: string
	t0?: bigint
	t1?: bigint
	t2: bigint
	t3?: bigint
	t4?: bigint
	t5?: bigint
	t6?: bigint
	t7?: bigint
	actionError?: string
}

const csvCell = (value: string | number | bigint | undefined): string => {
	if (value === undefined) return ''
	const text = String(value)
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const deltaMs = (start: bigint | undefined, end: bigint | undefined): number | undefined => {
	const duration = durationNanoseconds(start, end)
	return duration === undefined ? undefined : nanosecondsToMilliseconds(duration)
}

export class PerformanceReporter {
	readonly #rows: PerformanceRow[] = []

	record(event: DetectionEvent, result?: TriggerResult): void {
		const timestamps = event.timestamps
		const row: PerformanceRow = {
			messageId: event.messageId,
			verifiedSender: event.verifiedSender,
			detectionMode: event.detectionMode,
			t2: timestamps.t2SenderVerified
		}
		if (timestamps.t0Receive !== undefined) row.t0 = timestamps.t0Receive
		if (timestamps.t1Classified !== undefined) row.t1 = timestamps.t1Classified
		if (timestamps.t3TriggerDispatch !== undefined) row.t3 = timestamps.t3TriggerDispatch
		if (timestamps.t4ActionStart !== undefined) row.t4 = timestamps.t4ActionStart
		if (timestamps.t5StandardEvent !== undefined) row.t5 = timestamps.t5StandardEvent
		if (timestamps.t6RendererReceived !== undefined) row.t6 = timestamps.t6RendererReceived
		if (timestamps.t7PresentationEstimated !== undefined) row.t7 = timestamps.t7PresentationEstimated
		if (result?.error) row.actionError = result.error.message
		this.#rows.push(row)
	}

	get rows(): readonly PerformanceRow[] {
		return this.#rows
	}

	summaries(): Record<string, LatencySummary | undefined> {
		return {
			receiveToClassification: summarizeLatencies(this.#rows.map(row => deltaMs(row.t0, row.t1) ?? Number.NaN)),
			senderVerification: summarizeLatencies(this.#rows.map(row => deltaMs(row.t1 ?? row.t5, row.t2) ?? Number.NaN)),
			detectionToTrigger: summarizeLatencies(this.#rows.map(row => deltaMs(row.t2, row.t3) ?? Number.NaN)),
			triggerExecution: summarizeLatencies(this.#rows.map(row => deltaMs(row.t3, row.t4) ?? Number.NaN)),
			totalLocalProcessing: summarizeLatencies(this.#rows.map(row => deltaMs(row.t0 ?? row.t5, row.t4) ?? Number.NaN)),
			desktopRendering: summarizeLatencies(this.#rows.map(row => deltaMs(row.t6, row.t7) ?? Number.NaN))
		}
	}

	async exportCsv(directory: string, filename = `benchmark-${new Date().toISOString().replaceAll(':', '-')}.csv`): Promise<string> {
		await mkdir(directory, { recursive: true })
		const path = join(directory, filename)
		const headers = [
			'messageId',
			'verifiedSender',
			'detectionMode',
			'T0_ns',
			'T1_ns',
			'T2_ns',
			'T3_ns',
			'T4_ns',
			'T5_ns',
			'T6_ns',
			'T7_ns',
			'receive_to_classification_ms',
			'sender_verification_ms',
			'detection_to_trigger_ms',
			'trigger_execution_ms',
			'total_local_processing_ms',
			'desktop_rendering_ms',
			'actionError'
		]
		const lines = [headers.join(',')]
		for (const row of this.#rows) {
			lines.push(
				[
					row.messageId,
					row.verifiedSender,
					row.detectionMode,
					row.t0,
					row.t1,
					row.t2,
					row.t3,
					row.t4,
					row.t5,
					row.t6,
					row.t7,
					deltaMs(row.t0, row.t1),
					deltaMs(row.t1 ?? row.t5, row.t2),
					deltaMs(row.t2, row.t3),
					deltaMs(row.t3, row.t4),
					deltaMs(row.t0 ?? row.t5, row.t4),
					deltaMs(row.t6, row.t7),
					row.actionError
				].map(csvCell).join(',')
			)
		}

		await writeFile(path, `${lines.join('\n')}\n`, 'utf8')
		return path
	}
}
