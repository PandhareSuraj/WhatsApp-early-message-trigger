import { describe, expect, it } from 'vitest'
import { popupPositionSchema } from '../src/config.js'
import { describeDisplay, popupLayout, type PopupDisplay } from '../src/desktop/popup-position.js'

const primary: PopupDisplay = {
	id: 1, label: 'Primary', scaleFactor: 1.25,
	bounds: { x: 0, y: 0, width: 1536, height: 864 },
	workArea: { x: 0, y: 0, width: 1536, height: 824 }
}
const secondary: PopupDisplay = {
	id: 2, label: 'Second', scaleFactor: 1,
	bounds: { x: -1600, y: -75, width: 1600, height: 900 },
	workArea: { x: -1560, y: -45, width: 1560, height: 870 }
}
const displays = [secondary, primary]

describe('Windows popup placement', () => {
	it('defaults to center on the primary work area', () => {
		const { rect, position } = popupLayout(displays, primary, 'image')
		expect(rect).toEqual({ x: 678, y: 322, width: 180, height: 180 })
		expect(popupLayout(displays, primary, 'image', position).rect).toEqual(rect)
	})
	it('reports monitor pixels and excludes the bottom taskbar at 125% scaling', () => {
		const display = describeDisplay(primary, primary.id)
		expect(display).toMatchObject({ primary: true, width: 1920, height: 1080 })
		expect(display.image).toMatchObject({ width: 225, height: 225, minX: 0, minY: 0, maxX: 1695, maxY: 805 })
		expect(display.text.maxX).toBe(1395)
	})
	it('converts pixel offsets into device-independent coordinates', () => {
		const requested = { displayId: 1, x: 1000, y: 500 }
		const layout = popupLayout(displays, primary, 'image', requested)
		expect(layout.position).toEqual(requested)
		expect(layout.rect).toMatchObject({ x: 800, y: 400 })
	})
	it('clamps to a left/top taskbar on a screen with a negative origin', () => {
		const layout = popupLayout(displays, primary, 'image', { displayId: 2, x: 0, y: 0 })
		expect(layout.position).toEqual({ displayId: 2, x: 40, y: 30 })
		expect(layout.rect).toMatchObject({ x: -1560, y: -45 })
	})
	it('keeps the full alert on screen after a resolution change', () => {
		const layout = popupLayout(displays, primary, 'text', { displayId: 1, x: 3000, y: 2000 })
		expect(layout.position).toEqual({ displayId: 1, x: 1395, y: 805 })
	})
	it('centers on primary if the configured monitor is unplugged', () => {
		expect(popupLayout([primary], primary, 'image', { displayId: 2, x: 800, y: 570 }))
			.toEqual(popupLayout([primary], primary, 'image'))
	})
	it('rejects fractional, incomplete, negative, or non-numeric offsets', () => {
		for (const input of [{ x: 1.2, y: 5 }, { x: 1 }, { x: 0, y: -1 }, { x: '0', y: 0 }]) {
			expect(popupPositionSchema.safeParse({ ...input, displayId: 1 }).success).toBe(false)
		}
	})
})
