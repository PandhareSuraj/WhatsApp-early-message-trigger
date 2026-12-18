import { constants } from 'node:fs'
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AppConfig } from '../config.js'

async function installIfMissing(source: string, destination: string): Promise<void> {
	try {
		await copyFile(source, destination, constants.COPYFILE_EXCL)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
	}
}

export async function preparePortableProfile(application: string, userData: string): Promise<string> {
	// The self-extracting launcher's files disappear on exit. Keep each Windows user's
	// settings and linked session separate from those files and from older CLI builds.
	const profile = join(userData, 'portable')
	await mkdir(join(profile, 'assets'), { recursive: true })
	const configPath = join(profile, 'config.json')
	await installIfMissing(join(application, 'dist/portable/config.json'), configPath)
	await installIfMissing(join(application, 'assets/trigger.png'), join(profile, 'assets/trigger.png'))
	return configPath
}

export async function savePortableSettings(directory: string, settings: AppConfig): Promise<void> {
	await saveSettingsFile(join(directory, 'config.json'), settings)
}

export async function saveSettingsFile(file: string, settings: AppConfig): Promise<void> {
	await writeFile(file + '.tmp', JSON.stringify(settings, null, 2), 'utf8')
	await rename(file + '.tmp', file)
}
