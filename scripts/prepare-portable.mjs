import { mkdir, writeFile } from 'node:fs/promises'
import { loadConfig } from '../dist/src/config.js'
import { readTriggerImage } from '../dist/src/triggers/image.js'

// Every build starts with neutral defaults. Never read the developer's config or profile.
const { config: portable } = await loadConfig('config.example.json')
if (portable.whatsapp.targetNumber !== '12025550123' || portable.trigger.type !== 'image' ||
    portable.trigger.imagePath !== 'assets/trigger.png' || portable.trigger.apiEndpoint ||
    portable.trigger.clickPosition || portable.trigger.popupPosition) {
  throw new Error('Restore the neutral example configuration before packaging.')
}
await readTriggerImage(portable.trigger.imagePath, portable.trigger.maxImageBytes)
await mkdir('dist/portable', { recursive: true })
await writeFile('dist/portable/config.json', JSON.stringify(portable, null, 2))
