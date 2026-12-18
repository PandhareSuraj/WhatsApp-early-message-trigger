import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.js'
import { preparePortableProfile, savePortableSettings } from '../src/desktop/portable.js'
import { readTriggerImage } from '../src/triggers/image.js'

describe('portable app profile', () => {
	let root: string | undefined
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true })
		root = undefined
	})

	async function fixture() {
		root = await mkdtemp(join(tmpdir(), 'trigger-profile-'))
		const app = join(root, 'app')
		const user = join(root, 'user')
		await mkdir(join(app, 'dist/portable'), { recursive: true })
		await mkdir(join(app, 'assets'))
		await copyFile('config.example.json', join(app, 'dist/portable/config.json'))
		await copyFile('assets/trigger.png', join(app, 'assets/trigger.png'))
		return { app, user }
	}

	it('installs the image and settings without a session on a fresh PC', async () => {
		const { app, user } = await fixture()
		const path = await preparePortableProfile(app, user)
		const { config, baseDirectory } = await loadConfig(path)
		expect((await readdir(baseDirectory)).sort()).toEqual(['assets', 'config.json'])
		expect(config.trigger.type).toBe('image')
		const alert = await readTriggerImage(join(baseDirectory, config.trigger.imagePath), config.trigger.maxImageBytes)
		expect(alert.image.length).toBe(1024)
		expect(alert.mime).toBe('image/png')
	})

	it('keeps local settings and linked-device files between launches', async () => {
		const { app, user } = await fixture()
		const { config, baseDirectory } = await loadConfig(await preparePortableProfile(app, user))
		config.whatsapp.targetNumber = '12025550124'
		config.trigger.popupDurationMs = 1200
		await savePortableSettings(baseDirectory, config)
		await mkdir(join(baseDirectory, 'auth'))
		const marker = join(baseDirectory, 'auth', 'test-marker')
		await writeFile(marker, 'synthetic')
		const next = await loadConfig(await preparePortableProfile(app, user))
		expect(next.config).toEqual(config)
		expect(await readFile(marker, 'utf8')).toBe('synthetic')
		expect((await loadConfig(join(app, 'dist/portable/config.json'))).config.whatsapp.targetNumber).toBe('12025550123')
	})
})
