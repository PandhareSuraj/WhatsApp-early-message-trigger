import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import type { PopupPosition } from '../config.js'
import { leftClick } from '../triggers/click.js'
import { clickLayout } from './popup-position.js'

export function resolveClick(position?: PopupPosition) {
	const { display, x, y } = clickLayout(screen.getAllDisplays(), position)
	const origin = screen.dipToScreenPoint({ x: display.bounds.x, y: display.bounds.y })
	return { display, origin, point: { x: origin.x + x, y: origin.y + y } }
}

export async function prepareClick(position: PopupPosition | undefined, enabled: () => boolean) {
	if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Left click requires Windows x64.')
	const { windowsMouse } = await import('../triggers/windows-click.js')
	const { point, origin } = resolveClick(position)
	return leftClick(point, windowsMouse(origin), enabled)
}

// The preview is a mouse-transparent window. It never loads the input driver.
export class ClickPreview {
	#window: BrowserWindow | undefined
	#timer: NodeJS.Timeout | undefined

	hide() {
		clearTimeout(this.#timer)
		if (this.#window && !this.#window.isDestroyed()) this.#window.destroy()
		this.#window = undefined
	}

	async show(directory: string, position?: PopupPosition) {
		this.hide()
		const { display, point } = resolveClick(position)
		const dip = screen.screenToDipPoint(point)
		const { bounds } = display
		const size = 80
		const x = Math.max(bounds.x, Math.min(dip.x - size / 2, bounds.x + bounds.width - size))
		const y = Math.max(bounds.y, Math.min(dip.y - size / 2, bounds.y + bounds.height - size))
		const win = new BrowserWindow({
			x, y, width: size, height: size, show: false, frame: false, transparent: true,
			focusable: false, skipTaskbar: true, resizable: false, hasShadow: false,
			webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false }
		})
		this.#window = win
		win.setIgnoreMouseEvents(true)
		win.setAlwaysOnTop(true, 'screen-saver')
		try {
			await win.loadFile(join(directory, 'click-preview.html'))
			if (win.isDestroyed()) return
			const corner = screen.dipToScreenPoint(win.getContentBounds())
			const scale = display.scaleFactor
			await win.webContents.insertCSS('#point {left:' + (point.x - corner.x + 0.5) / scale +
				'px;top:' + (point.y - corner.y + 0.5) / scale + 'px}')
			if (win.isDestroyed()) return
			win.showInactive()
			this.#timer = setTimeout(() => this.hide(), 2200)
		} catch (error) {
			this.hide()
			throw error
		}
	}
}
