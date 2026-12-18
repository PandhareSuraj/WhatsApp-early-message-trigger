import { join } from 'node:path'
import { BrowserWindow, ipcMain, screen } from 'electron'
import { resolveConfigPath, type AppConfig, type PopupPosition } from '../config.js'
import { readTriggerImage } from '../triggers/image.js'
import { describeDisplay, popupLayout, type PopupKind } from './popup-position.js'

export function displayOptions() {
	const primary = screen.getPrimaryDisplay()
	return screen.getAllDisplays().map(display => describeDisplay(display, primary.id))
}

export class AlertPopup {
	readonly window: BrowserWindow
	readonly #baseDirectory: string
	#timer: NodeJS.Timeout | undefined
	#sequence = 0
	#kind: PopupKind = 'image'
	#position: PopupPosition | undefined
	#ready = false

	constructor(directory: string, preload: string) {
		this.#baseDirectory = directory
		this.window = new BrowserWindow({
			width: 180, height: 180, show: false, frame: false, alwaysOnTop: true,
			focusable: false, skipTaskbar: true, resizable: false, minimizable: false,
			backgroundColor: '#020617',
			webPreferences: { backgroundThrottling: false, preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
		})
		this.window.setAlwaysOnTop(true, 'screen-saver')
		this.window.webContents.on('did-start-loading', () => { this.#ready = false })
		this.window.webContents.on('render-process-gone', () => {
			this.#ready = false
			this.hide()
		})
	}

	load(htmlDirectory: string) {
		return this.window.loadFile(join(htmlDirectory, 'popup.html'))
	}

	position(requested: PopupPosition | undefined = this.#position) {
		const layout = popupLayout(screen.getAllDisplays(), screen.getPrimaryDisplay(), this.#kind, requested)
		this.#position = requested
		this.window.setBounds(layout.rect, false)
		return layout.position
	}

	async prepare(settings: AppConfig['trigger']) {
		this.hide()
		this.#ready = false
		this.#kind = settings.type === 'image' ? 'image' : 'text'
		let imageDataUrl: string | undefined
		if (this.#kind === 'image') {
			const { image, mime } = await readTriggerImage(resolveConfigPath(this.#baseDirectory, settings.imagePath), settings.maxImageBytes)
			imageDataUrl = 'data:' + mime + ';base64,' + image.toString('base64')
		}
		this.#position = settings.popupPosition
		this.position()
		const id = ++this.#sequence
		const sender = this.window.webContents
		await new Promise<void>((resolve, reject) => {
			function finish(success: boolean) {
				clearTimeout(timeout)
				ipcMain.off('popup:prepared', prepared)
				if (success) resolve()
				else reject(new Error('Unable to display this alert. Check the selected image and try again.'))
			}
			function prepared(event: Electron.IpcMainEvent, seq: number, ok: boolean) {
				if (event.sender === sender && seq === id) finish(ok)
			}
			const timeout = setTimeout(() => finish(false), 8000)
			ipcMain.on('popup:prepared', prepared)
			sender.send('popup:prepare', { sequence: id, imageDataUrl, text: settings.text })
		})
		this.#ready = true
	}

	show(duration: number) {
		const win = this.window
		if (!this.#ready || win.isDestroyed() || win.webContents.isCrashed()) throw new Error('Popup unavailable')
		clearTimeout(this.#timer)
		if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver')
		win.showInactive()
		win.moveTop()
		if (!win.isVisible()) throw new Error('Windows did not show the popup')
		this.#timer = setTimeout(() => this.hide(), duration)
	}

	hide() {
		clearTimeout(this.#timer)
		if (!this.window.isDestroyed()) this.window.hide()
	}
}
