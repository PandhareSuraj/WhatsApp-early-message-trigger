import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { WASocket } from 'baileys'
import { app, BrowserWindow, dialog, ipcMain, screen } from 'electron'
import QRCode from 'qrcode'
import { configSchema, loadConfig, normalizePhoneNumber, popupPositionSchema, resolveConfigPath, type AppConfig } from '../config.js'
import { WhatsAppTriggerEngine } from '../core/engine.js'
import { AlertPopup, displayOptions } from './alert-popup.js'
import { PerformanceReporter } from '../performance/reporter.js'
import { TriggerEngine } from '../triggers/trigger-engine.js'
import { WhatsAppConnection } from '../whatsapp/connection.js'
import { preparePortableProfile, savePortableSettings, saveSettingsFile } from './portable.js'

interface DesktopSettings {
	targetNumber: string
	detectionMode: 'standard' | 'experimental'
	triggerType: 'text' | 'image'
	triggerText: string
	imagePath: string
	popupDurationMs: number
}

interface DesktopStatus {
	connection: string
	monitoring: boolean
	lastDetection?: string
	triggerCount: number
	latestLatencyMs?: number
	message?: string | undefined
	qrDataUrl?: string | undefined
}

const sourceDirectory = dirname(fileURLToPath(import.meta.url))
const projectDirectory = app.getAppPath()
const developmentDirectory = resolve(sourceDirectory, '../../..')
const applicationDirectory = app.isPackaged ? projectDirectory : developmentDirectory
const preloadPath = join(applicationDirectory, 'src/desktop/preload.cjs')
const htmlDirectory = join(applicationDirectory, 'src/desktop')
const primary = !app.isPackaged || app.requestSingleInstanceLock()
if (!primary) app.quit()

let controlWindow: BrowserWindow | undefined
let popup: AlertPopup
let connection: WhatsAppConnection | undefined
let engine: WhatsAppTriggerEngine | undefined
let config: AppConfig
let baseDirectory: string
let settingsPath: string
const performance = new PerformanceReporter()
let status: DesktopStatus = { connection: 'idle', monitoring: false, triggerCount: 0 }

app.on('second-instance', () => {
	if (controlWindow?.isMinimized()) controlWindow.restore()
	controlWindow?.show()
	controlWindow?.focus()
})

const sendStatus = (update: Partial<DesktopStatus>): void => {
	status = { ...status, ...update }
	if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('monitor:status', status)
}

const createWindows = async (): Promise<void> => {
	popup = new AlertPopup(baseDirectory, preloadPath)
	const refreshDisplays = () => {
		if (popup.window.isDestroyed() || !controlWindow || controlWindow.isDestroyed()) return
		popup.position()
		controlWindow.webContents.send('popup:displays', displayOptions())
	}
	screen.on('display-added', refreshDisplays)
	screen.on('display-removed', refreshDisplays)
	screen.on('display-metrics-changed', refreshDisplays)
	controlWindow = new BrowserWindow({
		width: 608,
		height: 764,
		show: false,
		autoHideMenuBar: true,
		backgroundColor: '#0b141a',
		minWidth: 460,
		minHeight: 520,
		webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
	})
	// The control panel can request monitoring as soon as its script runs.
	await popup.load(htmlDirectory)
	await controlWindow.loadFile(join(htmlDirectory, 'control.html'))
	controlWindow.show()
	controlWindow.focus()
	controlWindow.on('closed', () => {
		controlWindow = undefined
		app.quit()
	})
}

let busy = false

function desktopSettings(): DesktopSettings {
	return {
		targetNumber: config.whatsapp.targetNumber,
		triggerText: config.trigger.text,
		triggerType: config.trigger.type === 'image' ? 'image' : 'text',
		detectionMode: config.detection.mode,
		imagePath: config.trigger.imagePath,
		popupDurationMs: config.trigger.popupDurationMs
	}
}

function validateSettings(settings: DesktopSettings): AppConfig {
	if (settings.triggerType !== 'image' && settings.triggerType !== 'text') throw new Error('Select text or image')
	return configSchema.parse({
		...config,
		whatsapp: { ...config.whatsapp, targetNumber: normalizePhoneNumber(settings.targetNumber) },
		detection: { ...config.detection, mode: settings.detectionMode },
		trigger: {
			...config.trigger, type: settings.triggerType, text: settings.triggerText,
			imagePath: settings.imagePath, popupDurationMs: settings.popupDurationMs
		}
	})
}

const stopMonitoring = async (): Promise<void> => {
	const previous = connection
	connection = undefined
	await engine?.stop()
	engine = undefined
	await previous?.stop()
	popup.hide()
	sendStatus({ monitoring: false, connection: 'stopped', qrDataUrl: undefined, message: undefined })
}

async function startMonitoring(runConfig: AppConfig) {
	const selected = runConfig.trigger
	await popup.prepare(selected)
	if (app.isPackaged && JSON.stringify(runConfig) !== JSON.stringify(config)) {
		await savePortableSettings(baseDirectory, runConfig)
	}
	config = runConfig
	const trigger = new TriggerEngine({ name: selected.type, execute: () => popup.show(selected.popupDurationMs) }, {
		onResult: (event, result) => {
			if (config.performance.enabled) performance.record(event, result)
			const latestLatencyMs = Number(result.startedAt - event.detectedAt) / 1_000_000
			sendStatus({
				lastDetection: new Date().toLocaleTimeString(),
				triggerCount: status.triggerCount + (result.error ? 0 : 1),
				latestLatencyMs,
				message: result.error ? 'Message detected but popup failed. Stop and restart monitoring.' : 'Message detected · ' + selected.type + ' popup shown'
			})
		}
	})
	const activeEngine = new WhatsAppTriggerEngine(runConfig, trigger)
	engine = activeEngine
	const owner = new WhatsAppConnection(runConfig, baseDirectory, {
		showQr: value => {
			void QRCode.toDataURL(value, { margin: 3, width: 256 }).then(
				qrDataUrl => {
					if (connection === owner && owner.status === 'connecting') sendStatus({ qrDataUrl, message: 'Scan to link this PC' })
				},
				() => { if (connection === owner) sendStatus({ message: 'Unable to render QR code' }) }
			)
		}
	})
	connection = owner
	owner.on('status', event => {
		if (connection !== owner) return
		const ready = event.status === 'open'
		sendStatus({
			connection: event.status, monitoring: ready, qrDataUrl: undefined,
			message: ready
				? (runConfig.detection.mode === 'experimental' ? 'Listening with the standard detector' : 'Listening for incoming messages')
				: event.status === 'logged-out' ? 'This device was logged out. Link this PC again.'
				: event.status === 'closed' ? 'Connection interrupted' : 'Connecting to WhatsApp…'
		})
	})
	owner.on('error', () => { if (connection === owner) sendStatus({ message: 'WhatsApp session error' }) })
	// A QR scan can take minutes. Keep Stop and Test available during that wait.
	void owner.start(socket => activeEngine.start(socket as WASocket)).catch(async () => {
		if (connection !== owner) return
		const loggedOut = owner.status === 'logged-out'
		await stopMonitoring()
		sendStatus({ message: loggedOut ? 'Session expired. Link this PC again.' : 'Could not connect. Check your internet and click Start monitoring to retry.' })
	})
}

ipcMain.handle('monitor:settings', () => ({
	settings: desktopSettings(),
	displays: displayOptions(),
	position: config.trigger.popupPosition,
	autoStart: app.isPackaged || process.argv.includes('--monitor')
}))

ipcMain.handle('monitor:start', async (_event, input: DesktopSettings) => {
	if (busy || connection) throw new Error('Stop the existing monitor first.')
	busy = true
	try {
		await startMonitoring(validateSettings(input))
		return status
	} finally {
		busy = false
	}
})

ipcMain.handle('monitor:stop', async () => {
	if (busy) throw new Error('Wait for startup to finish.')
	busy = true
	try {
		await stopMonitoring()
		return status
	} finally {
		busy = false
	}
})

ipcMain.handle('trigger:test', async (_event, input: DesktopSettings) => {
	if (busy) throw new Error('Preparing the popup.')
	busy = true
	try {
		const selected = validateSettings(input).trigger
		if (!connection) await popup.prepare(selected)
		popup.show(selected.popupDurationMs)
		return true
	} finally {
		busy = false
	}
})

ipcMain.handle('popup:position', async (event, input: DesktopSettings, requested: unknown) => {
	if (event.sender !== controlWindow?.webContents || busy) throw new Error('Wait for the current action to finish.')
	const position = popupPositionSchema.parse(requested)
	if (!screen.getAllDisplays().some(d => d.id === position.displayId)) throw new Error('Select an available screen.')
	busy = true
	try {
		const selected = connection ? config.trigger : validateSettings(input).trigger
		if (!connection) await popup.prepare(selected)
		const actual = popup.position(position)
		const updated = { ...config, trigger: { ...config.trigger, popupPosition: actual } }
		try {
			const stored = app.isPackaged ? config : (await loadConfig(settingsPath)).config
			await saveSettingsFile(settingsPath, { ...stored, trigger: { ...stored.trigger, popupPosition: actual } })
		} catch (error) {
			await popup.prepare(config.trigger)
			throw error
		}
		config = updated
		popup.show(selected.popupDurationMs)
		return actual
	} finally {
		busy = false
	}
})

ipcMain.handle('report:export', async () => {
	if (performance.rows.length === 0) throw new Error('No measured detections are available')
	return performance.exportCsv(resolveConfigPath(baseDirectory, config.performance.logDirectory))
})

// Electron must finish loading this ES module before it can signal ready.
void app.whenReady().then(async () => {
	if (!primary) return
	const configArg = process.argv.find(arg => arg.startsWith('--monitor-config='))
	const configPath = app.isPackaged
		? await preparePortableProfile(projectDirectory, app.getPath('userData'))
		: configArg ? resolve(configArg.slice('--monitor-config='.length)) : join(developmentDirectory, 'config.json')
	const loaded = await loadConfig(configPath)
	settingsPath = configPath
	config = loaded.config
	baseDirectory = loaded.baseDirectory
	await createWindows()
	process.stdout.write('Electron main: control panel created\n')
}).catch(() => {
	dialog.showErrorBox('WhatsApp Trigger Engine', 'Could not open the app. Check your settings and write access to ' + app.getPath('userData'))
	app.exit(1)
})

app.on('before-quit', event => {
	if (connection) {
		event.preventDefault()
		void stopMonitoring().finally(() => {
			app.removeAllListeners('before-quit')
			app.quit()
		})
	}
})

app.on('window-all-closed', () => app.quit())
