import { mkdir } from 'node:fs/promises'
import type { AuthenticationState } from 'baileys'
import { useMultiFileAuthState } from 'baileys'

export interface PersistentAuthState {
	state: AuthenticationState
	saveCreds: () => Promise<void>
}

export const loadAuthentication = async (directory: string): Promise<PersistentAuthState> => {
	await mkdir(directory, { recursive: true, mode: 0o700 })
	return useMultiFileAuthState(directory)
}
