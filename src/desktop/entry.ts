import { app, dialog } from 'electron'
import { privateDirectory } from './private-files.js'

// Finish choosing local Chromium storage before Electron emits 'ready'.
// No command-line or profile value selects a portable session directory.
try {
	if (app.isPackaged) {
		const { localAppRoot } = await import('./windows-profile.js')
		const root = localAppRoot()
		await privateDirectory(root)
		app.setPath('userData', root)
		app.setPath('sessionData', root)
	}
	await import('./main.js')
} catch {
	dialog.showErrorBox('WhatsApp Trigger Engine', 'Windows could not initialize private storage on this PC.')
	app.exit(1)
}
