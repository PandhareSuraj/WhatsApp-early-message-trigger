import koffi from 'koffi'
import { inputBytes, type MouseDriver, type Pixel } from './click.js'

export function windowsMouse(origin: Pixel): MouseDriver {
	if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Left click requires Windows x64.')
	const user = koffi.load('user32.dll')
	const metric = user.func('int __stdcall GetSystemMetrics(int)')
	const state = user.func('int16_t __stdcall GetAsyncKeyState(int)')
	const clip = user.func('int __stdcall GetClipCursor(_Out_ void *rect)')
	const monitor = user.func('uintptr_t __stdcall MonitorFromPoint(int64_t point, uint32_t flags)')
	const send = user.func('uint32_t __stdcall SendInput(uint32_t count, const void *inputs, int size)')
	const bounds = Buffer.alloc(16)
	const heldKeys = [1, 2, 4, 5, 6, 16, 17, 18, 91, 92] // mouse buttons, Shift, Ctrl, Alt, Windows
	const monitorAt = ({ x, y }: Pixel) => monitor((BigInt(y) << 32n) | BigInt.asUintN(32, BigInt(x)), 0)
	const expected = monitorAt(origin)
	if (!expected) throw new Error('Windows could not identify the selected screen.')
	return {
		desktop: () => ({ x: metric(76), y: metric(77), width: metric(78), height: metric(79) }),
		checkPoint(point) {
			if (monitorAt(point) !== expected) throw new Error('Click skipped. Check the selected screen.')
			if (heldKeys.some(key => state(key) & 0x8000)) throw new Error('Click skipped while a mouse button or modifier was held.')
			if (!clip(bounds) || point.x < bounds.readInt32LE(0) || point.y < bounds.readInt32LE(4) ||
				point.x >= bounds.readInt32LE(8) || point.y >= bounds.readInt32LE(12)) {
				throw new Error('Click skipped. The cursor cannot reach this position.')
			}
		},
		send: inputs => send(inputs.length / inputBytes, inputs, inputBytes)
	}
}
