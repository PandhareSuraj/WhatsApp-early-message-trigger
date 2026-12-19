import { join } from 'node:path'
import koffi from 'koffi'
import type { DeviceProtection } from './private-files.js'

// Ask Windows for the current user's non-roaming local folder. Never fall back
// to the working directory, the EXE's directory, or Electron's Roaming default.
export function localAppRoot(): string {
	const folder = koffi.load('shell32.dll').func('int __stdcall SHGetFolderPathW(void *, int, void *, uint32_t, _Out_ void *)')
	const path = Buffer.alloc(260 * 2)
	if (folder(null, 0x1c, null, 0, path) !== 0) throw new Error('Local AppData unavailable')
	const local = path.toString('utf16le').split('\0')[0]
	if (!local || !/^[A-Za-z]:\\/.test(local)) throw new Error('A local Windows profile is required')
	return join(local, 'WhatsAppTriggerEngineLocal')
}

const crypt = koffi.load('crypt32.dll')
const free = koffi.load('kernel32.dll').func('void * __stdcall LocalFree(void *)')
koffi.struct('WTE_DATA_BLOB', { length: 'uint32_t', data: 'void *' })
const dpapi = (name: string) => crypt.func('int __stdcall ' + name +
	'(const WTE_DATA_BLOB *, void *, void *, void *, void *, uint32_t, _Out_ WTE_DATA_BLOB *)')
const protect = dpapi('CryptProtectData')
const unprotect = dpapi('CryptUnprotectData')
const noPrompt = 1
const machine = 4

function transform(fn: typeof protect, data: Buffer, flags: number): Buffer | undefined {
	const out = {} as { length: number; data: bigint }
	if (!fn({ length: data.length, data }, null, null, null, null, flags, out)) return undefined
	try {
		return Buffer.from(koffi.decode(out.data, 'uint8_t', out.length))
	} finally {
		free(out.data)
	}
}

// The inner layer restricts the key to the Windows user. The outer one also
// requires this Windows installation, even for roaming domain credentials.
export const windowsProtection: DeviceProtection = {
	wrap(key) {
		const user = transform(protect, key, noPrompt)
		const bound = user && transform(protect, user, noPrompt | machine)
		if (!bound) throw new Error('Windows could not protect the profile')
		return bound
	},
	unwrap(blob) {
		const user = transform(unprotect, blob, noPrompt)
		return user && transform(unprotect, user, noPrompt)
	}
}
