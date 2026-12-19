import { randomBytes } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { configSchema, normalizePhoneNumber, type AppConfig } from '../config.js'
import { loadLocalAuth } from './local-auth.js'
import { openDeviceFiles, openPrivateFiles, type DeviceProtection } from './private-files.js'

export async function preparePortableProfile(application: string, localRoot: string, protection: DeviceProtection) {
	const files = await openDeviceFiles(localRoot, protection)
	const defaults = configSchema.parse(JSON.parse(await readFile(join(application, 'dist/portable/config.json'), 'utf8')))
	const saved = await files.read('settings')
	const config = saved ? configSchema.parse(JSON.parse(saved.toString('utf8'))) : structuredClone(defaults)
	config.whatsapp.targetNumber = normalizePhoneNumber(config.whatsapp.targetNumber)
	// Packaged paths are local policy. Never accept an external auth or log path from settings.
	config.whatsapp.authDirectory = 'auth'
	config.performance.logDirectory = 'logs'
	// The stock image is bundled in the application, never copied from another user.
	const image = join(application, 'assets/trigger.png')
	const openSession = async (fresh: boolean) => {
		const existing = fresh ? undefined : await files.read('session')
		const secret = existing ?? randomBytes(32)
		const session = await openPrivateFiles(files.directory, secret)
		if (!existing) await files.write('session', secret)
		return session
	}
	let session = await openSession(false)
	return {
		config,
		baseDirectory: files.directory,
		sampleNumber: defaults.whatsapp.targetNumber,
		imagePath: (path: string) => path === defaults.trigger.imagePath ? image : path,
		save: (settings: AppConfig) => files.write('settings', Buffer.from(JSON.stringify(settings))),
		authLoader: () => loadLocalAuth(session),
		async hasSession() {
			const stored = await session.read('creds')
			return !!(stored && JSON.parse(stored.toString('utf8')).me?.id)
		},
		async newSession() {
			// Retire only this installation's key. Never log out a different device
			// or use an auth path from the renderer to delete files.
			session = await openSession(true)
		}
	}
}

export type PortableProfile = Awaited<ReturnType<typeof preparePortableProfile>>

export async function saveSettingsFile(file: string, settings: AppConfig): Promise<void> {
	await writeFile(file + '.tmp', JSON.stringify(settings, null, 2), 'utf8')
	await rename(file + '.tmp', file)
}
