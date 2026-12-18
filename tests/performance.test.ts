import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { summarizeLatencies } from '../src/performance/benchmark.js'
import { PerformanceReporter } from '../src/performance/reporter.js'

describe('performance measurement', () => {
	it('calculates deterministic summary statistics', () => {
		const summary = summarizeLatencies([1, 2, 3, 4, 100])
		expect(summary).toEqual({
			count: 5,
			minimumMs: 1,
			averageMs: 22,
			medianMs: 3,
			p95Ms: 100,
			p99Ms: 100,
			maximumMs: 100
		})
	})

	it('exports monotonic timestamps and derived milliseconds', async () => {
		const reporter = new PerformanceReporter()
		reporter.record({
			messageId: 'id,"quoted"',
			verifiedSender: '12025550123@s.whatsapp.net',
			detectionMode: 'standard',
			receivedAt: 1_000_000n,
			detectedAt: 3_000_000n,
			timestamps: {
				t1Classified: 2_000_000n,
				t2SenderVerified: 3_000_000n,
				t3TriggerDispatch: 4_000_000n,
				t4ActionStart: 5_000_000n,
				t5StandardEvent: 1_000_000n
			}
		})
		const directory = await mkdtemp(join(tmpdir(), 'trigger-report-'))
		const path = await reporter.exportCsv(directory, 'result.csv')
		const csv = await readFile(path, 'utf8')
		expect(csv).toContain('detection_to_trigger_ms')
		expect(csv).toContain('1')
		expect(csv).toContain('"id,""quoted"""')
	})

	it('does not report statistics for unavailable timestamp stages', () => {
		const reporter = new PerformanceReporter()
		expect(reporter.summaries().desktopRendering).toBeUndefined()
	})
})
