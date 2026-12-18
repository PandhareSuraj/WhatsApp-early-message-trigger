import { mkdir, writeFile } from 'node:fs/promises'
import { loadConfig } from '../dist/src/config.js'
import { readTriggerImage } from '../dist/src/triggers/image.js'

// Only include the chosen sender. Never embed a session, API endpoint, or local path.
const { config: local } = await loadConfig()
const { config: portable } = await loadConfig('config.example.json')
if (local.whatsapp.targetNumber === portable.whatsapp.targetNumber) {
  throw new Error('Set the actual sender in config.json before building a personal EXE.')
}
portable.whatsapp.targetNumber = local.whatsapp.targetNumber
await readTriggerImage(portable.trigger.imagePath, portable.trigger.maxImageBytes)
await mkdir('dist/portable', { recursive: true })
await writeFile('dist/portable/config.json', JSON.stringify(portable, null, 2))
