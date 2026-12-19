import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import koffi from 'koffi'
import type { PopupPosition } from '../config.js'
import { leftClick } from '../triggers/click.js'
import { clickLayout, previewBounds } from './popup-position.js'

// Electron reports rounded window bounds in DIPs. Read the actual client
// origin in physical pixels to avoid a second rounding error inside the window.
const clientToScreen = process.platform === 'win32'
	? koffi.load('user32.dll').func('int __stdcall ClientToScreen(uintptr_t hwnd, void *point)')
	: undefined

function clientOrigin(win: BrowserWindow) {
	if (!clientToScreen) return screen.dipToScreenPoint(win.getContentBounds())
	const point = Buffer.alloc(8)
	if (!clientToScreen(win.getNativeWindowHandle().readBigUInt64LE(), point)) {
		throw new Error('Windows could not locate the preview window.')
	}
	return { x: point.readInt32LE(0), y: point.readInt32LE(4) }
}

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
		const bounds = previewBounds(display.bounds, screen.screenToDipPoint(point))
		const win = new BrowserWindow({
			...bounds, show: false, frame: false, transparent: true,
			focusable: false, skipTaskbar: true, resizable: false, hasShadow: false,
			webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
		})
		this.#window = win
		win.setIgnoreMouseEvents(true)
		win.setAlwaysOnTop(true, 'screen-saver')
		try {
			await win.loadFile(join(directory, 'click-preview.html'))
			if (win.isDestroyed()) throw new Error('Preview cancelled.')
			const corner = clientOrigin(win)
			const scale = display.scaleFactor
			const x = (point.x - corner.x + 0.5) / scale
			const y = (point.y - corner.y + 0.5) / scale
			const { width, height } = win.getContentBounds()
			if (x < 0 || y < 0 || x >= width || y >= height) {
				throw new Error('The preview window missed the target. Check the selected screen.')
			}
			await win.webContents.insertCSS('#point {left:' + x + 'px;top:' + y + 'px}')
			if (win.isDestroyed()) throw new Error('Preview cancelled.')
			win.showInactive()
			win.moveTop()
			if (!win.isVisible()) throw new Error('Windows could not show the crosshair.')
			this.#timer = setTimeout(() => this.hide(), 5000)
		} catch (error) {
			if (this.#window === win) this.hide()
			throw error
		}
	}
}
