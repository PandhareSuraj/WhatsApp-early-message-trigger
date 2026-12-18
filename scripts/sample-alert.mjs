// Reproducible, low-colour test fixture for the 1 KiB receive alert.
import { mkdir, writeFile } from 'node:fs/promises'
import { crc32 } from 'node:zlib'
import { PNG } from 'pngjs'

const icon = new PNG({width: 128, height: 128})
const ink = 0x071a29ff
const paper = 0xf5fffaff
const green = 0x39e4aeff
const coral = 0xff644fff
for (let y = 0; y < icon.height; y++) {
	for (let x = 0; x < icon.width; x++) {
		const roundBox = (cx, cy, w, h, radius) => {
			const dx = Math.max(0, Math.abs(x - cx) - w + radius)
			const dy = Math.max(0, Math.abs(y - cy) - h + radius)
			return dx * dx + dy * dy <= radius * radius
		}
		let rgba = 0
		if (roundBox(60, 61, 55, 46, 24) || (x >= 22 && x <= 54 && y >= 98 && y <= 135 - x * 0.6)) rgba = green
		if (roundBox(60, 62, 37, 26, 8)) rgba = ink
		if (roundBox(60, 62, 32, 21, 4)) {
			const fold = 64 - Math.abs(x - 60) * 0.66
			rgba = y > fold && y < fold + 7 ? ink : paper
		}
		if (roundBox(104, 24, 23, 23, 23)) rgba = ink
		if (roundBox(104, 24, 19, 19, 19)) rgba = coral
		if (roundBox(104, 19, 3, 8, 3) || roundBox(104, 33, 3, 3, 3)) rgba = paper
		icon.data.writeUInt32BE(rgba, 4 * (y * icon.width + x))
	}
}
// Include a PNG title and exercise the inclusive limit with a real 1024-byte file.
const encoded = PNG.sync.write(icon, {filterType: 1, deflateStrategy: 1, deflateLevel: 9})
const title = Buffer.from('tEXtTitle\0New message alert', 'latin1')
const chunk = Buffer.alloc(title.length + 8)
chunk.writeUInt32BE(title.length - 4)
title.copy(chunk, 4)
chunk.writeUInt32BE(crc32(title), title.length + 4)
const png = Buffer.concat([encoded.subarray(0, -12), chunk, encoded.subarray(-12)])
if (png.length !== 1024) throw new Error(`Expected exactly 1024 bytes, got ${png.length}`)
if (!PNG.sync.read(png).data.equals(icon.data)) throw new Error('Image round trip failed')
await mkdir(new URL('../assets/', import.meta.url), {recursive:true})
await writeFile(new URL('../assets/trigger.png', import.meta.url), png, {flag:process.argv.includes('--replace-sample') ? 'w' : 'wx'})
console.log(`Created 128×128 sample alert (${png.length} bytes)`)
