import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { preparePortableProfile } from '../src/desktop/portable.js'
import { readTriggerImage } from '../src/triggers/image.js'
import type { DeviceProtection } from '../src/desktop/private-files.js'

// Simulate the OS boundary independently of filesystem paths. The Windows-only
// smoke test also exercises the actual user + machine DPAPI provider.
function binding(device: number): DeviceProtection {
	return {
		wrap: key => Buffer.concat([Buffer.from([device]), key]),
		unwrap: bytes => bytes[0] === device ? bytes.subarray(1) : undefined
	}
}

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

	it('ignores old portable and project profiles and loads the bundled image', async () => {
		const { app, user } = await fixture()
		await mkdir(join(user, 'portable', 'auth'), { recursive: true })
		const legacy = join(user, 'portable', 'auth', 'creds.json')
		await writeFile(legacy, 'must never be loaded')
		await writeFile(join(user, 'portable', 'config.json'), 'invalid legacy configuration')
		await writeFile(join(app, 'config.json'), 'private developer settings')
		const profile = await preparePortableProfile(app, user, binding(1))
		expect(profile.config.whatsapp.targetNumber).toBe('12025550123')
		expect(await profile.hasSession()).toBe(false)
		expect((await profile.authLoader()).state.creds.me).toBeUndefined()
		const alert = await readTriggerImage(profile.imagePath(profile.config.trigger.imagePath), 1024)
		expect(alert.image.length).toBe(1024)
		expect(await readFile(legacy, 'utf8')).toBe('must never be loaded')
	})

	it('restores settings and credentials only on the original device, including after a complete folder copy', async () => {
		const { app, user } = await fixture()
		const one = await preparePortableProfile(app, user, binding(1))
		one.config.whatsapp.targetNumber = '12025550124'
		one.config.trigger.popupDurationMs = 1200
		one.config.trigger.clickPosition = { displayId: 5, x: 150, y: 94 }
		await one.save(one.config)
		const auth = await one.authLoader()
		auth.state.creds.me = { id: 'synthetic@s.whatsapp.net', name: 'fixture' }
		await auth.saveCreds()
		await auth.state.keys.set({ 'lid-mapping': { synthetic: '12025550124' } })
		const again = await preparePortableProfile(app, user, binding(1))
		expect(again.config).toEqual(one.config)
		expect(await again.hasSession()).toBe(true)
		expect((await again.authLoader()).state.creds.me).toEqual(auth.state.creds.me)
		const other = join(root!, 'copied')
		await cp(user, other, { recursive: true })
		const two = await preparePortableProfile(app, other, binding(2))
		expect(await two.hasSession()).toBe(false)
		expect(two.config.whatsapp.targetNumber).toBe('12025550123')
		expect(two.config.trigger.clickPosition).toBeUndefined()
		expect((await two.authLoader()).state.creds.me).toBeUndefined()
		expect(await (await two.authLoader()).state.keys.get('lid-mapping', ['synthetic'])).toEqual({})
		expect(await one.hasSession()).toBe(true)
		for (const file of await readdir(user, { recursive: true })) {
			if (!file.endsWith('.bin')) continue
			const data = await readFile(join(user, file))
			expect(data.includes('12025550124')).toBe(false)
			expect(data.includes('synthetic')).toBe(false)
		}
	})

	it('rotates the login without losing settings or resurrecting previous key records', async () => {
		const { app, user } = await fixture()
		const profile = await preparePortableProfile(app, user, binding(1))
		profile.config.whatsapp.targetNumber = '12025550125'
		profile.config.whatsapp.authDirectory = '../other-pc'
		profile.config.performance.logDirectory = '../shared'
		await profile.save(profile.config)
		const old = await profile.authLoader()
		old.state.creds.me = { id: 'local@s.whatsapp.net' }
		await old.saveCreds()
		await old.state.keys.set({ session: { alice: Buffer.from('local') } })
		await profile.newSession()
		await old.saveCreds()
		const next = await preparePortableProfile(app, user, binding(1))
		expect(next.config.whatsapp).toMatchObject({ targetNumber: '12025550125', authDirectory: 'auth' })
		expect(next.config.performance.logDirectory).toBe('logs')
		expect(await next.hasSession()).toBe(false)
		expect(await (await next.authLoader()).state.keys.get('session', ['alice'])).toEqual({})
	})

	it('round trips binary keys, app state, listing, removal and clearing without clearing login', async () => {
		const { app, user } = await fixture()
		const profile = await preparePortableProfile(app, user, binding(1))
		const auth = await profile.authLoader()
		auth.state.creds.me = { id: 'local@s.whatsapp.net' }
		await auth.saveCreds()
		const bytes = Buffer.from([1, 3, 5])
		await auth.state.keys.set({
			session: { abc: bytes }, 'app-state-sync-key': { 'abc+/': { keyData: bytes } },
			'device-list': { abc: ['1', '2'] }
		})
		const { keys } = (await profile.authLoader()).state
		expect((await keys.get('session', ['abc'])).abc).toEqual(bytes)
		expect((await keys.get('app-state-sync-key', ['abc+/']))['abc+/']?.keyData).toEqual(bytes)
		const ids = []
		for await (const id of keys.listIds!('device-list')) ids.push(id)
		expect(ids).toEqual(['abc'])
		await keys.set({ session: { abc: null } })
		expect(await keys.get('session', ['abc'])).toEqual({})
		await keys.clear!()
		expect(await keys.get('device-list', ['abc'])).toEqual({})
		expect(await profile.hasSession()).toBe(true)
	})

	it('never uses unprotected credentials if Windows protection fails', async () => {
		const { app, user } = await fixture()
		await expect(preparePortableProfile(app, user, { wrap: () => Buffer.alloc(0), unwrap: () => undefined }))
			.rejects.toThrow('protect')
		expect(await readdir(user)).toEqual([])
	})
})
