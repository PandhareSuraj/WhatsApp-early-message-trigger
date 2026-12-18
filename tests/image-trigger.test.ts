import { mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ImageTrigger } from '../src/triggers/image.js'

const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

describe('image trigger preparation', () => {
	it('rejects a missing image', async () => {
		const action = new ImageTrigger(join(tmpdir(), 'missing-trigger.png'), 1024, vi.fn())
		await expect(action.prepare()).rejects.toThrow()
	})

	it('rejects an oversized image before loading it', async () => {
		const directory = await mkdtemp(join(tmpdir(), 'trigger-image-'))
		const path = join(directory, 'large.png')
		await writeFile(path, Buffer.concat([pngHeader, Buffer.alloc(1024)]))
		await expect(new ImageTrigger(path, 1024, vi.fn()).prepare()).rejects.toThrow('configured limit')
	})

	it('rejects a signature without a PNG image', async () => {
		const directory = await mkdtemp(join(tmpdir(), 'trigger-image-'))
		const path = join(directory, 'small.png')
		await writeFile(path, pngHeader)
		await expect(new ImageTrigger(path, 1024, vi.fn()).prepare()).rejects.toThrow('PNG')
	})

	it('preloads a real PNG at the exact 1 KiB boundary', async () => {
		const path = join(process.cwd(), 'assets', 'trigger.png')
		const sample = await readFile(path)
		expect(sample.length).toBe(1024)
		await expect(new ImageTrigger(path, 1023, vi.fn()).prepare()).rejects.toThrow('configured limit')
		const present = vi.fn()
		const action = new ImageTrigger(path, 1024, present)
		await action.prepare()
		action.execute({
			messageId: 'one',
			verifiedSender: '12025550123@s.whatsapp.net',
			detectionMode: 'standard',
			receivedAt: 1n,
			detectedAt: 2n,
			timestamps: { t2SenderVerified: 2n }
		})
		expect(present).toHaveBeenCalledOnce()
		expect(present.mock.calls[0]?.[0]).toEqual(sample)
	})
})
