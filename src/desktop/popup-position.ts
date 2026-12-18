import type { Display, Rectangle } from 'electron'
import type { PopupPosition } from '../config.js'

export type PopupDisplay = Pick<Display, 'id' | 'label' | 'bounds' | 'workArea' | 'scaleFactor'>
export type PopupKind = 'image' | 'text'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

// Window bounds are in Electron's device-independent units. User offsets are in
// physical pixels relative to the selected monitor, including a left or top taskbar.
function geometry(display: PopupDisplay, kind: PopupKind) {
	const { bounds, workArea, scaleFactor } = display
	const width = Math.min(kind === 'image' ? 180 : 420, workArea.width)
	const height = Math.min(180, workArea.height)
	const left = workArea.x - bounds.x
	const top = workArea.y - bounds.y
	const right = left + workArea.width - width
	const bottom = top + workArea.height - height
	const pixels = (n: number) => Math.round(n * scaleFactor)
	return {
		width, height, left, top, right, bottom,
		limits: {
			width: pixels(width), height: pixels(height),
			minX: pixels(left), maxX: pixels(right), minY: pixels(top), maxY: pixels(bottom),
			centerX: pixels(Math.round((left + right) / 2)),
			centerY: pixels(Math.round((top + bottom) / 2))
		}
	}
}

export function describeDisplay(display: PopupDisplay, primaryId: number) {
	return {
		id: display.id, label: display.label, primary: display.id === primaryId,
		width: Math.round(display.bounds.width * display.scaleFactor),
		height: Math.round(display.bounds.height * display.scaleFactor),
		scale: display.scaleFactor,
		image: geometry(display, 'image').limits,
		text: geometry(display, 'text').limits
	}
}

export function popupLayout(displays: PopupDisplay[], primary: PopupDisplay, kind: PopupKind, requested?: PopupPosition) {
	const selected = displays.find(d => d.id === requested?.displayId)
	const display = selected ?? primary
	const area = geometry(display, kind)
	const { scaleFactor, bounds } = display
	const x = selected && requested ? requested.x : area.limits.centerX
	const y = selected && requested ? requested.y : area.limits.centerY
	const dx = clamp(Math.round(x / scaleFactor), area.left, area.right)
	const dy = clamp(Math.round(y / scaleFactor), area.top, area.bottom)
	const rect: Rectangle = { x: bounds.x + dx, y: bounds.y + dy, width: area.width, height: area.height }
	return {
		rect,
		position: { displayId: display.id, x: Math.round(dx * scaleFactor), y: Math.round(dy * scaleFactor) }
	}
}
