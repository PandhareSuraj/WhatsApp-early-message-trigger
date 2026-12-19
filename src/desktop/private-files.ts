import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface DeviceProtection {
	wrap(key: Buffer): Buffer
	unwrap(data: Buffer): Buffer | undefined
}

export async function privateDirectory(directory: string) {
	await mkdir(directory, { recursive: true, mode: 0o700 })
	const info = await lstat(directory)
	if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('A private local directory is required')
}

async function readOptional(file: string) {
	try {
		if ((await lstat(file)).isSymbolicLink()) throw new Error('Unexpected link in profile')
		return await readFile(file)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
		throw error
	}
}

async function atomicWrite(path: string, bytes: Buffer) {
	const temp = path + '.' + randomUUID() + '.tmp'
	await writeFile(temp, bytes, { mode: 0o600, flag: 'wx' })
	try {
		await rename(temp, path)
	} catch (error) {
		await unlink(temp).catch(() => undefined)
		throw error
	}
}

// Only the main process has this key. A different Windows login or computer
// gets a new namespace without inspecting the other profile's settings or auth.
export async function openDeviceFiles(root: string, protection: DeviceProtection) {
	await privateDirectory(root)
	const marker = join(root, 'device.key')
	const saved = await readOptional(marker)
	let key = saved && protection.unwrap(saved)
	if (key?.length !== 32) {
		key = randomBytes(32)
		const wrapped = protection.wrap(key)
		if (!protection.unwrap(wrapped)?.equals(key)) throw new Error('Unable to verify local profile protection')
		await atomicWrite(marker, wrapped)
	}
	return openPrivateFiles(root, key)
}

export async function openPrivateFiles(parent: string, key: Buffer) {
	if (key.length !== 32) throw new Error('Invalid profile key')
	const directory = join(parent, createHash('sha256').update(key).digest('hex'))
	await privateDirectory(directory)
	const location = (name: string) => {
		if (!/^[a-z0-9_-]+$/.test(name)) throw new Error('Invalid profile record')
		return join(directory, name + '.bin')
	}
	return {
		directory,
		async read(name: string) {
			const data = await readOptional(location(name))
			if (!data) return undefined
			if (data.length < 28) throw new Error('Incomplete profile record')
			const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
			decipher.setAAD(Buffer.from(name))
			decipher.setAuthTag(data.subarray(12, 28))
			return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()])
		},
		async write(name: string, bytes: Buffer) {
			const iv = randomBytes(12)
			const cipher = createCipheriv('aes-256-gcm', key, iv)
			cipher.setAAD(Buffer.from(name))
			const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()])
			await atomicWrite(location(name), Buffer.concat([iv, cipher.getAuthTag(), encrypted]))
		},
		async remove(name: string) {
			try { await unlink(location(name)) }
			catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
		}
	}
}

export type PrivateFiles = Awaited<ReturnType<typeof openPrivateFiles>>
