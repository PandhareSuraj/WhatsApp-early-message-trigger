import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DisconnectReason, type WASocket } from 'baileys'
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, powerMonitor, screen } from 'electron'
import QRCode from 'qrcode'
import { configSchema, loadConfig, normalizePhoneNumber, popupPositionSchema, resolveConfigPath, type AppConfig, type PopupPosition } from '../config.js'
import { ClickPreview, prepareClick, resolveClick } from './click-target.js'
import { WhatsAppTriggerEngine } from '../core/engine.js'
import { AlertPopup, displayOptions } from './alert-popup.js'
import { PerformanceReporter } from '../performance/reporter.js'
import { TriggerEngine } from '../triggers/trigger-engine.js'
import { WhatsAppConnection, type ConnectionStatusEvent } from '../whatsapp/connection.js'
import { preparePortableProfile, type PortableProfile, saveSettingsFile } from './portable.js'

interface DesktopSettings {
	targetNumber: string
	detectionMode: 'standard' | 'experimental'
	triggerType: 'text' | 'image' | 'click'
	clickPosition?: PopupPosition
	triggerText: string
	imagePath: string
	popupDurationMs: number
}

interface DesktopStatus {
	connection: string
	monitoring: boolean
	linked?: boolean
	stopShortcut?: boolean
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
let profile: PortableProfile | undefined
let firstLink = false
let pairingOnly = false
let expired = false

let controlWindow: BrowserWindow | undefined
let popup: AlertPopup
let connection: WhatsAppConnection | undefined
let engine: WhatsAppTriggerEngine | undefined
let config: AppConfig
let baseDirectory: string
let settingsPath: string
const performance = new PerformanceReporter()
const preview = new ClickPreview()
const stopShortcut = 'Control+Shift+F8'
let layoutRevision = 0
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
		disarmClick('Screen layout changed. Review the click position before restarting.')
		if (popup.window.isDestroyed() || !controlWindow || controlWindow.isDestroyed()) return
		popup.position()
		controlWindow.webContents.send('popup:displays', displayOptions())
	}
	screen.on('display-added', refreshDisplays)
	screen.on('display-removed', refreshDisplays)
	screen.on('display-metrics-changed', refreshDisplays)
	powerMonitor.on('lock-screen', () => disarmClick('PC locked. Start monitoring again when ready.'))
	powerMonitor.on('suspend', () => disarmClick('PC suspended. Start monitoring again when ready.'))
	controlWindow = new BrowserWindow({
		width: 608,
		height: Math.min(880, screen.getPrimaryDisplay().workArea.height),
		show: false,
		autoHideMenuBar: true,
		backgroundColor: '#0b141a',
		minWidth: 460,
		minHeight: 520,
		webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true }
	})
	// The control panel can request monitoring as soon as its script runs.
	controlWindow.webContents.on('will-navigate', event => event.preventDefault())
	controlWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
	await popup.load(htmlDirectory)
	await controlWindow.loadFile(join(htmlDirectory, 'control.html'))
	controlWindow.webContents.on('render-process-gone', () => disarmClick('Control panel closed.'))
	controlWindow.webContents.on('did-start-loading', () => disarmClick('Control panel reloaded.'))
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
		targetNumber: profile?.sampleNumber === config.whatsapp.targetNumber ? '' : config.whatsapp.targetNumber,
		triggerText: config.trigger.text,
		triggerType: config.trigger.type === 'click' || config.trigger.type === 'image' ? config.trigger.type : 'text',
		detectionMode: config.detection.mode,
		imagePath: config.trigger.imagePath,
		popupDurationMs: config.trigger.popupDurationMs
	}
}

function validateSettings(settings: DesktopSettings): AppConfig {
	if (!['image', 'text', 'click'].includes(settings.triggerType)) throw new Error('Select a trigger action.')
	const click = settings.triggerType === 'click'
	if (click) resolveClick(settings.clickPosition)
	return configSchema.parse({
		...config,
		whatsapp: { ...config.whatsapp, targetNumber: normalizePhoneNumber(settings.targetNumber) },
		detection: { ...config.detection, mode: settings.detectionMode },
		trigger: {
			...config.trigger, type: settings.triggerType,
			...(click ? { clickPosition: settings.clickPosition } : {
				text: settings.triggerText, imagePath: settings.imagePath, popupDurationMs: settings.popupDurationMs
			})
		}
	})
}

function preparePopup(trigger: AppConfig['trigger']) {
	return popup.prepare(profile ? { ...trigger, imagePath: profile.imagePath(trigger.imagePath) } : trigger)
}

function persist(settings: AppConfig) {
	return profile ? profile.save(settings) : saveSettingsFile(settingsPath, settings)
}

function disarmClick(reason: string) {
	layoutRevision++
	preview.hide()
	if (connection && !pairingOnly && config.trigger.type === 'click') void stopMonitoring(reason)
}

let stopping: Promise<void> | undefined
function stopMonitoring(reason?: string, silent = false): Promise<void> {
	stopping ??= disconnect(reason, silent).finally(() => { stopping = undefined })
	return stopping
}

async function disconnect(reason: string | undefined, silent: boolean): Promise<void> {
	const previous = connection
	connection = undefined
	pairingOnly = false
	if (status.stopShortcut) globalShortcut.unregister(stopShortcut)
	status.stopShortcut = false
	preview.hide()
	const stopped = engine?.stop()
	engine = undefined
	await stopped
	await previous?.stop()
	if (expired && profile) {
		try {
			await profile.newSession()
			firstLink = true
			expired = false
		} catch {
			reason = 'Could not reset the expired login. Check disk access and link this PC again.'
		}
	}
	popup.hide()
	if (!silent) sendStatus({ monitoring: false, linked: false, connection: 'stopped', qrDataUrl: undefined, message: reason })
}

async function startMonitoring(runConfig: AppConfig) {
	const selected = runConfig.trigger
	const click = selected.type === 'click'
	const revision = layoutRevision
	preview.hide()
	popup.hide()
	let owner: WhatsAppConnection
	const action = click
		? await prepareClick(selected.clickPosition, () => revision === layoutRevision && connection === owner && owner.status === 'open')
		: { name: selected.type, execute: () => popup.show(selected.popupDurationMs) }
	if (!click) await preparePopup(selected)
	if (profile && JSON.stringify(runConfig) !== JSON.stringify(config)) {
		await profile.save(runConfig)
	}
	config = runConfig
	if (click && (revision !== layoutRevision || !controlWindow)) throw new Error('Review the click position and start again.')
	const pointLabel = 'X ' + selected.clickPosition?.x + ', Y ' + selected.clickPosition?.y
	const readyMessage = click ? 'Left click enabled · ' + pointLabel :
		runConfig.detection.mode === 'experimental' ? 'Listening with the standard detector' : 'Listening for incoming messages'
	const trigger = new TriggerEngine(action, {
		onResult: (event, result) => {
			if (config.performance.enabled) performance.record(event, result)
			const latestLatencyMs = Number(result.startedAt - event.detectedAt) / 1_000_000
			sendStatus({
				lastDetection: new Date().toLocaleTimeString(),
				triggerCount: status.triggerCount + (result.error ? 0 : 1),
				latestLatencyMs,
				message: click ? (result.error?.message ?? 'Left click sent · ' + pointLabel)
					: result.error ? 'Message detected but popup failed. Stop and restart monitoring.' : 'Message detected · ' + selected.type + ' popup shown'
			})
		}
	})
	const activeEngine = new WhatsAppTriggerEngine(runConfig, trigger)
	engine = activeEngine
	owner = connect(runConfig, readyMessage, activeEngine)
}

function connect(runConfig: AppConfig, readyMessage: string, activeEngine?: WhatsAppTriggerEngine) {
	pairingOnly = !activeEngine
	const click = !!activeEngine && runConfig.trigger.type === 'click'
	const owner = new WhatsAppConnection(runConfig, baseDirectory, {
		...(profile ? { authLoader: profile.authLoader } : {}),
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
	if (click) {
		try {
			status.stopShortcut = globalShortcut.register(stopShortcut, () => disarmClick('Click monitoring stopped by keyboard.'))
		} catch {
			status.stopShortcut = false
		}
	}
	owner.on('status', (event: ConnectionStatusEvent) => {
		if (connection !== owner) return
		if (event.status === 'logged-out') {
			expired = event.statusCode === DisconnectReason.loggedOut
			const message = expired ? 'This PC was logged out. Link this PC again with a fresh QR code.' :
				event.statusCode === DisconnectReason.connectionReplaced ? 'Connection replaced. Close any other copy of the app and retry.' :
				event.statusCode === DisconnectReason.forbidden ? 'WhatsApp refused this connection. Check account access.' :
				'WhatsApp could not use this session. Try linking this PC again.'
			void stopMonitoring(message)
			return
		}
		const ready = event.status === 'open'
		sendStatus({
			connection: event.status, monitoring: ready && !!activeEngine, linked: false, qrDataUrl: undefined,
			message: ready ? readyMessage
				: event.status === 'closed' ? 'Connection interrupted' : 'Connecting to WhatsApp…'
		})
	})
	owner.on('error', () => { if (connection === owner) sendStatus({ message: 'WhatsApp session error' }) })
	// A QR scan can take minutes. Keep Stop and Test available during that wait.
	void owner.start(activeEngine ? socket => activeEngine.start(socket as WASocket) : undefined).then(() => {
		if (connection !== owner) return
		firstLink = false
		if (!activeEngine) sendStatus({ message: 'Linked to this PC. Enter the target number, then start monitoring.', linked: true })
	}).catch(() => {
		if (connection !== owner) return
		void stopMonitoring('Could not connect. Check your internet or link this PC again.')
	})
	return owner
}

ipcMain.handle('monitor:link', async event => {
	if (!profile || !controlWindow || event.sender !== controlWindow.webContents) throw new Error('Use the Windows control panel.')
	if (busy || (connection && !pairingOnly) || stopping) throw new Error('Stop monitoring before linking.')
	busy = true
	try {
		if (!firstLink && !expired) {
			const result = await dialog.showMessageBox(controlWindow, {
				type: 'question', buttons: ['Cancel', 'Link again'], defaultId: 0, cancelId: 0,
				message: 'Replace the saved login on this PC?',
				detail: 'You will need to scan a new QR code. Your settings will stay here. Other PCs will remain linked.'
			})
			if (result.response !== 1) return false
		}
		if (pairingOnly) await stopMonitoring(undefined, true)
		if (!firstLink || expired) await profile.newSession()
		expired = false
		firstLink = true
		connect(config, 'Finishing setup on this PC…')
		return true
	} finally {
		busy = false
	}
})

ipcMain.handle('monitor:settings', () => ({
	settings: desktopSettings(),
	displays: displayOptions(),
	position: config.trigger.popupPosition,
	clickPosition: config.trigger.clickPosition,
	localProfile: !!profile,
	firstLink,
	autoStart: !firstLink && config.whatsapp.targetNumber !== profile?.sampleNumber &&
		config.trigger.type !== 'click' && (app.isPackaged || process.argv.includes('--monitor'))
}))

ipcMain.handle('monitor:start', async (event, input: DesktopSettings) => {
	if (event.sender !== controlWindow?.webContents) throw new Error('Start from the control panel.')
	if (busy || (connection && !pairingOnly) || stopping) throw new Error('Stop the existing monitor first.')
	busy = true
	try {
		const selected = validateSettings(input)
		if (pairingOnly) await stopMonitoring(undefined, true)
		if (profile && expired) {
			await profile.newSession()
			expired = false
		}
		await startMonitoring(selected)
		return status
	} finally {
		busy = false
	}
})

ipcMain.handle('monitor:stop', async () => {
	if (busy && !(connection && config.trigger.type === 'click')) throw new Error('Wait for startup to finish.')
	busy = true
	try {
		await stopMonitoring()
		return status
	} finally {
		busy = false
	}
})

ipcMain.handle('trigger:test', async (event, input: DesktopSettings) => {
	if (event.sender !== controlWindow?.webContents || busy) throw new Error('Wait for the current action to finish.')
	busy = true
	try {
		const active = connection && !pairingOnly ? config.trigger : undefined
		// A point preview needs only the selected display and physical coordinates.
		if ((active?.type ?? input.triggerType) === 'click') {
			const point = popupPositionSchema.parse(active ? active.clickPosition : input.clickPosition)
			await preview.show(htmlDirectory, point)
			return true
		}
		const selected = active ?? validateSettings(input).trigger
		preview.hide()
		if (!connection || pairingOnly) await preparePopup(selected)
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
		const active = connection && !pairingOnly ? config.trigger : undefined
		if ((active?.type ?? input.triggerType) === 'click') {
			if (active) throw new Error('Stop monitoring before moving the click position.')
			resolveClick(position)
			const stored = app.isPackaged ? config : (await loadConfig(settingsPath)).config
			await persist({ ...stored, trigger: { ...stored.trigger, clickPosition: position } })
			config = { ...config, trigger: { ...config.trigger, clickPosition: position } }
			await preview.show(htmlDirectory, position)
			return position
		}
		const selected = active ?? validateSettings(input).trigger
		preview.hide()
		if (!connection || pairingOnly) await preparePopup(selected)
		const actual = popup.position(position)
		const updated = { ...config, trigger: { ...config.trigger, popupPosition: actual } }
		try {
			const stored = app.isPackaged ? config : (await loadConfig(settingsPath)).config
			await persist({ ...stored, trigger: { ...stored.trigger, popupPosition: actual } })
		} catch (error) {
			await preparePopup(config.trigger)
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

async function boot() {
	if (app.isPackaged) {
		const { windowsProtection } = await import('./windows-profile.js')
		const root = app.getPath('userData')
		if (!app.requestSingleInstanceLock()) {
			app.quit()
			return
		}
		await app.whenReady()
		profile = await preparePortableProfile(projectDirectory, root, windowsProtection)
		config = profile.config
		baseDirectory = profile.baseDirectory
		firstLink = !(await profile.hasSession())
	} else {
		await app.whenReady()
		const configArg = process.argv.find(arg => arg.startsWith('--monitor-config='))
		settingsPath = configArg ? resolve(configArg.slice('--monitor-config='.length)) : join(developmentDirectory, 'config.json')
		const loaded = await loadConfig(settingsPath)
		config = loaded.config
		baseDirectory = loaded.baseDirectory
	}
	await createWindows()
	process.stdout.write('Electron main: control panel created\n')
}

void boot().catch(() => {
	dialog.showErrorBox('WhatsApp Trigger Engine', 'Could not open the local profile. Check Windows permissions and disk space.')
	app.exit(1)
})

app.on('before-quit', event => {
	if (connection || stopping) {
		event.preventDefault()
		void stopMonitoring().finally(() => {
			app.removeAllListeners('before-quit')
			app.quit()
		})
	}
})

app.on('window-all-closed', () => app.quit())
