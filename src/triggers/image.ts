import { readFile, stat } from 'node:fs/promises'
import type { DetectionEvent } from '../core/types.js'
import type { TriggerAction } from './trigger-engine.js'

export async function readTriggerImage(path: string, maximumBytes: number) {
	const limit = Math.min(maximumBytes, 1024)
	const metadata = await stat(path)
	if (!metadata.isFile()) throw new Error('Image is not a file')
	if (metadata.size > limit) throw new Error(`Image exceeds configured limit of ${limit} bytes`)
	const image = await readFile(path)
	if (image.length > limit) throw new Error('Image grew past configured limit')
	const png = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
	const webp = image.toString('latin1', 0, 4) === 'RIFF' && image.toString('latin1', 8, 12) === 'WEBP'
	if (!png && !webp) throw new Error('Trigger image must be PNG or WebP')
	if (png && (image.length < 45 || image.toString('latin1', 12, 16) !== 'IHDR' ||
		image.readUInt32BE(16) > 4096 || image.readUInt32BE(20) > 4096)) throw new Error('Invalid or oversized PNG dimensions')
	return { image, mime: png ? 'image/png' : 'image/webp' }
}

export class ImageTrigger implements TriggerAction {
	readonly name = 'image'
	readonly #path: string
	readonly #maximumBytes: number
	readonly #present: (image: Uint8Array, event: DetectionEvent) => void
	#image: Uint8Array | undefined

	constructor(path: string, maximumBytes: number, present: (image: Uint8Array, event: DetectionEvent) => void) {
		this.#path = path
		this.#maximumBytes = maximumBytes
		this.#present = present
	}

	async prepare(): Promise<void> {
		this.#image = (await readTriggerImage(this.#path, this.#maximumBytes)).image
	}

	execute(event: DetectionEvent): void {
		if (!this.#image) throw new Error('Image trigger was not prepared')
		this.#present(this.#image, event)
	}
}
