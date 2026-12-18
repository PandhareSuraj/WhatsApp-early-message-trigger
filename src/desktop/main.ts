import { access, copyFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { WASocket } from 'baileys'
import { app, BrowserWindow, ipcMain } from 'electron'
import QRCode from 'qrcode'
import { configSchema, loadConfig, normalizePhoneNumber, resolveConfigPath, type AppConfig } from '../config.js'
import { WhatsAppTriggerEngine } from '../core/engine.js'
import { readTriggerImage } from '../triggers/image.js'
import { PerformanceReporter } from '../performance/reporter.js'
import { TriggerEngine } from '../triggers/trigger-engine.js'
import { WhatsAppConnection } from '../whatsapp/connection.js'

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

let controlWindow: BrowserWindow | undefined
let popupWindow: BrowserWindow | undefined
let connection: WhatsAppConnection | undefined
let engine: WhatsAppTriggerEngine | undefined
let popupTimer: NodeJS.Timeout | undefined
let config: AppConfig
let baseDirectory: string
const performance = new PerformanceReporter()
let status: DesktopStatus = { connection: 'idle', monitoring: false, triggerCount: 0 }

const sendStatus = (update: Partial<DesktopStatus>): void => {
	status = { ...status, ...update }
	if (controlWindow && !controlWindow.isDestroyed()) controlWindow.webContents.send('monitor:status', status)
}

const createWindows = async (): Promise<void> => {
	popupWindow = new BrowserWindow({
		width: 420,
		height: 180,
		show: false,
		frame: false,
		alwaysOnTop: true,
		focusable: false,
		skipTaskbar: true,
		resizable: false,
		webPreferences: { backgroundThrottling: false, preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
	})
	controlWindow = new BrowserWindow({
		width: 620,
		height: 790,
		show: true,
		minWidth: 540,
		minHeight: 620,
		webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
	})
	await Promise.all([
		popupWindow.loadFile(join(htmlDirectory, 'popup.html')),
		controlWindow.loadFile(join(htmlDirectory, 'control.html'))
	])
	controlWindow.show()
	controlWindow.focus()
	controlWindow.on('closed', () => {
		controlWindow = undefined
		app.quit()
	})
}

let sequence = 0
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

function hidePopup() {
	clearTimeout(popupTimer)
	if (popupWindow && !popupWindow.isDestroyed()) popupWindow.hide()
}

async function preparePopup(settings: AppConfig['trigger']) {
	const popup = popupWindow
	if (!popup || popup.isDestroyed()) throw new Error('Popup unavailable')
	hidePopup()
	let imageDataUrl: string | undefined
	if (settings.type === 'image') {
		const { image, mime } = await readTriggerImage(resolveConfigPath(baseDirectory, settings.imagePath), settings.maxImageBytes)
		imageDataUrl = 'data:' + mime + ';base64,' + image.toString('base64')
	}
	popup.setSize(imageDataUrl ? 180 : 420, 180)
	popup.center()
	const id = ++sequence
	await new Promise<void>((resolve, reject) => {
		function finish(success: boolean) {
			clearTimeout(timeout)
			ipcMain.off('popup:prepared', prepared)
			if (success) resolve()
			else reject(new Error('The popup could not decode or prepare the selected image.'))
		}
		function prepared(event: Electron.IpcMainEvent, seq: number, ok: boolean) {
			if (event.sender === popup?.webContents && seq === id) finish(ok)
		}
		const timeout = setTimeout(() => finish(false), 8000)
		ipcMain.on('popup:prepared', prepared)
		popup.webContents.send('popup:prepare', { sequence: id, imageDataUrl, text: settings.text })
	})
}

function showPopup(duration: number) {
	if (!popupWindow || popupWindow.isDestroyed()) throw new Error('Popup unavailable')
	popupWindow.showInactive()
	clearTimeout(popupTimer)
	popupTimer = setTimeout(hidePopup, duration)
}

const stopMonitoring = async (): Promise<void> => {
	const previous = connection
	connection = undefined
	await engine?.stop()
	engine = undefined
	await previous?.stop()
	hidePopup()
	sendStatus({ monitoring: false, connection: 'stopped', qrDataUrl: undefined, message: undefined })
}

async function startMonitoring(runConfig: AppConfig) {
	const selected = runConfig.trigger
	await preparePopup(selected)
	const trigger = new TriggerEngine({ name: selected.type, execute: () => showPopup(selected.popupDurationMs) }, {
		onResult: (event, result) => {
			if (config.performance.enabled) performance.record(event, result)
			const latestLatencyMs = Number(result.startedAt - event.detectedAt) / 1_000_000
			sendStatus({
				lastDetection: new Date().toLocaleTimeString(),
				triggerCount: status.triggerCount + 1,
				latestLatencyMs,
				message: result.error ? 'Popup failed' : 'Message detected · ' + selected.type + ' popup shown'
			})
		}
	})
	engine = new WhatsAppTriggerEngine(runConfig, trigger)
	const owner = new WhatsAppConnection(runConfig, baseDirectory, {
		showQr: value => {
			void QRCode.toDataURL(value, { margin: 1, width: 240 }).then(
				qrDataUrl => {
					if (connection === owner && owner.status === 'connecting') sendStatus({ qrDataUrl, message: 'Scan in WhatsApp Linked devices.' })
				},
				() => sendStatus({ message: 'Unable to render QR code' })
			)
		}
	})
	connection = owner
	owner.on('status', event => {
		if (connection !== owner) return
		const ready = event.status === 'open'
		sendStatus({
			connection: event.status, monitoring: ready, qrDataUrl: undefined,
			message: ready ? (runConfig.detection.mode === 'experimental' ? 'Using standard fallback' : 'Listening for incoming messages') : undefined
		})
	})
	owner.on('error', () => sendStatus({ message: 'WhatsApp session error' }))
	try {
		const socket = await owner.start()
		await engine.start(socket as WASocket)
	} catch (error) {
		await stopMonitoring()
		throw error
	}
}

ipcMain.handle('monitor:settings', () => ({
	settings: desktopSettings(),
	autoStart: process.argv.includes('--monitor')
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
	await stopMonitoring()
	return status
})

ipcMain.handle('trigger:test', async (_event, input: DesktopSettings) => {
	if (busy) throw new Error('Preparing the popup.')
	busy = true
	try {
		const selected = validateSettings(input).trigger
		if (!connection) await preparePopup(selected)
		showPopup(selected.popupDurationMs)
		return true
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
	const configArg = process.argv.find(arg => arg.startsWith('--monitor-config='))
	let configPath = configArg ? resolve(configArg.slice('--monitor-config='.length)) : join(developmentDirectory, 'config.json')
	if (app.isPackaged) {
		const userDataDirectory = app.getPath('userData')
		await mkdir(userDataDirectory, { recursive: true })
		configPath = join(userDataDirectory, 'config.json')
		await access(configPath).catch(() => copyFile(join(projectDirectory, 'config.json'), configPath))
	}
	const loaded = await loadConfig(configPath)
	config = loaded.config
	baseDirectory = loaded.baseDirectory
	if (app.isPackaged && config.trigger.imagePath === 'assets/trigger.png') {
		await mkdir(join(baseDirectory, 'assets'), { recursive: true })
		const sample = join(baseDirectory, 'assets/trigger.png')
		await access(sample).catch(() => copyFile(join(projectDirectory, 'assets/trigger.png'), sample))
	}
	await createWindows()
	process.stdout.write('Electron main: control panel created\n')
}).catch(() => {
	process.stderr.write('Could not load desktop settings or windows.\n')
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
