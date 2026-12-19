import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import type { WASocket } from 'baileys'
import { loadConfig, projectDirectory } from './config.js'
import { WhatsAppTriggerEngine } from './core/engine.js'
import { resolveDetectionMode } from './detectors/experimental.js'
import { PerformanceReporter } from './performance/reporter.js'
import { TextTrigger } from './triggers/text.js'
import { TriggerEngine } from './triggers/trigger-engine.js'
import { WindowsToastTrigger } from './triggers/windows-toast.js'
import { WhatsAppConnection } from './whatsapp/connection.js'

const configPath = process.argv[2] ? resolve(process.argv[2]) : resolve(process.cwd(), 'config.json')
const { config, baseDirectory } = await loadConfig(configPath)

// The desktop process owns the one linked-device socket for screen actions.
if (config.trigger.type === 'image' || config.trigger.type === 'click') {
	const require = createRequire(import.meta.url)
	const desktop = spawn(require('electron') as string, [
		projectDirectory,
		'--monitor', '--monitor-config=' + configPath
	], { stdio: 'inherit' })
	const [code] = await once(desktop, 'exit')
	process.exit(code ?? 1)
}

const detectionMode = resolveDetectionMode(config.detection.mode)
if (detectionMode.fallbackReason) process.stderr.write(`Experimental detector unavailable: ${detectionMode.fallbackReason}\n`)

const performance = new PerformanceReporter()
const action = config.trigger.type === 'windows-toast'
	? new WindowsToastTrigger(config.trigger.text, { onError: error => process.stderr.write(`Toast failed: ${error.message}\n`) })
	: config.trigger.type === 'text'
		? new TextTrigger(config.trigger.text)
		: (() => { throw new Error(`CLI supports text, windows-toast, image or click. Configured trigger is ${config.trigger.type}`) })()
const trigger = new TriggerEngine(action, {
	onResult: (event, result) => {
		if (config.performance.enabled) performance.record(event, result)
		if (result.error) process.stderr.write(`Trigger action failed: ${result.error.message}\n`)
	}
})
const engine = new WhatsAppTriggerEngine(config, trigger)
const connection = new WhatsAppConnection(config, baseDirectory)
connection.on('status', event => {
	process.stdout.write(`WhatsApp connection: ${event.status}\n`)
})
connection.on('error', error => {
	process.stderr.write(`WhatsApp error: ${error.message}\n`)
})

const socket = await connection.start()
await engine.start(socket as WASocket)
process.stdout.write(`Monitoring ${config.whatsapp.targetNumber} with the standard detector.\n`)

let shuttingDown = false
const shutdown = async (): Promise<void> => {
	if (shuttingDown) return
	shuttingDown = true
	process.stdout.write('Stopping monitoring...\n')
	await engine.stop()
	await connection.stop()
	if (config.performance.enabled && config.performance.exportCsv && performance.rows.length > 0) {
		const reportPath = await performance.exportCsv(resolve(baseDirectory, config.performance.logDirectory))
		process.stdout.write(`Performance report: ${reportPath}\n`)
	}
}

process.once('SIGINT', () => void shutdown().finally(() => process.exit(0)))
process.once('SIGTERM', () => void shutdown().finally(() => process.exit(0)))
