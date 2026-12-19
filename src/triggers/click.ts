import type { TriggerAction } from './trigger-engine.js'

export interface Pixel { x: number; y: number }
export interface DesktopRect extends Pixel { width: number; height: number }

export interface MouseDriver {
	desktop(): DesktopRect
	checkPoint(point: Pixel): void
	send(inputs: Buffer): number
}

// Win64 INPUT has an 8-byte aligned MOUSEINPUT union. Send all three records
// together so physical mouse movement cannot separate the move and button pair.
export const inputBytes = 40
function absolute(value: number, origin: number, size: number) {
	const offset = value - origin
	if (!Number.isInteger(offset) || !Number.isInteger(size) || size < 1 || size > 65536 || offset < 0 || offset >= size) {
		throw new Error('The click point cannot be addressed on this desktop.')
	}
	return Math.floor((offset + 0.5) * 65536 / size)
}

export function leftClick(point: Pixel, mouse: MouseDriver, enabled: () => boolean): TriggerAction {
	const target = { x: point.x, y: point.y }
	const rect = mouse.desktop()
	const inputs = Buffer.alloc(inputBytes * 3)
	inputs.writeInt32LE(absolute(target.x, rect.x, rect.width), 8)
	inputs.writeInt32LE(absolute(target.y, rect.y, rect.height), 12)
	inputs.writeUInt32LE(0xc001, 20) // MOVE | VIRTUALDESK | ABSOLUTE
	inputs.writeUInt32LE(2, inputBytes + 20) // LEFTDOWN
	inputs.writeUInt32LE(4, inputBytes * 2 + 20) // LEFTUP
	let disposed = false
	return {
		name: 'click',
		dispose() { disposed = true },
		execute() {
			if (disposed || !enabled()) throw new Error('Click skipped. Monitoring is inactive.')
			const current = mouse.desktop()
			if (current.x !== rect.x || current.y !== rect.y || current.width !== rect.width || current.height !== rect.height) {
				throw new Error('Desktop changed. Stop and review the click position.')
			}
			mouse.checkPoint(target)
			const sent = mouse.send(inputs)
			if (sent === 2) mouse.send(inputs.subarray(inputBytes * 2)) // release only, never retry a click
			if (sent !== 3) throw new Error('Windows did not accept the full click. Check window permissions.')
		}
	}
}
