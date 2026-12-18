// Run via npm run test:popup. Only synthetic events and bundled test assets are used.
import { strict as assert } from 'node:assert'
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { app, screen } from 'electron'
import { PNG } from 'pngjs'
import { loadConfig } from '../dist/src/config.js'
import { AlertPopup, displayOptions } from '../dist/src/desktop/alert-popup.js'
import { WhatsAppTriggerEngine } from '../dist/src/core/engine.js'
import { TriggerEngine } from '../dist/src/triggers/trigger-engine.js'

async function check() {
  const { config, baseDirectory } = await loadConfig('config.example.json')
  const dir = resolve(baseDirectory, 'src/desktop')
  const alert = new AlertPopup(baseDirectory, resolve(dir, 'preload.cjs'))
  const engineEvents = new EventEmitter()
  const results = []
  const trigger = new TriggerEngine({ name: 'image', execute: () => alert.show(1400) }, {
    onResult: (_event, result) => results.push(result)
  })
  const engine = new WhatsAppTriggerEngine(config, trigger)
  const receive = id => engineEvents.emit('messages.upsert', {
    type: 'notify', messages: [{ key: { id, remoteJid: config.whatsapp.targetNumber + '@s.whatsapp.net', fromMe: false } }]
  })
  try {
    await alert.load(dir)
    await alert.prepare(config.trigger)
    await engine.start({ ev: engineEvents, signalRepository: { lidMapping: { getPNForLID: async () => null } } })
    const primary = screen.getPrimaryDisplay()
    const { image: ranges, width, height, scale } = displayOptions().find(d => d.primary)
    console.log('Display', { width, height, scale, ranges })
    const point = alert.position({ displayId: primary.id, x: ranges.maxX, y: ranges.minY })
    assert.equal(point.x, ranges.maxX)
    assert.equal(point.y, ranges.minY)
    assert(!alert.window.isVisible())
    receive('synthetic-1')
    await wait(220)
    assert.equal(results.length, 1)
    assert.ifError(results[0].error)
    assert(alert.window.isVisible() && alert.window.isAlwaysOnTop() && !alert.window.isFocused())
    const bounds = alert.window.getBounds()
    assert(Math.abs((bounds.x - primary.bounds.x) * scale - point.x) < 2)
    assert(Math.abs((bounds.y - primary.bounds.y) * scale - point.y) < 2)
    const pixels = PNG.sync.read((await alert.window.webContents.capturePage()).toPNG())
    let green = 0, coral = 0, white = 0
    for (let i = 0; i < pixels.data.length; i += 4) {
      const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2]
      if (g > 180 && r < 100 && b > 115) green++
      if (r > 200 && g < 150 && b < 125) coral++
      if (r > 215 && g > 220 && b > 215) white++
    }
    console.log('Rendered envelope pixels', { green, coral, white })
    assert(green > 500 && coral > 100 && white > 200, 'Image was blank or missing')
    receive('synthetic-1')
    await wait(50)
    assert.equal(results.length, 1)
    await wait(1500)
    assert(!alert.window.isVisible())
    alert.position({ displayId: primary.id, x: ranges.centerX, y: ranges.centerY })
    receive('synthetic-2')
    await wait(200)
    assert.equal(results.length, 2)
    assert.ifError(results[1].error)
    assert(alert.window.isVisible())
    assert(Math.abs((alert.window.getBounds().x - primary.bounds.x) * scale - ranges.centerX) < 2)
    console.log('Visible image, correct position, deduplication, auto-hide and reuse passed')
  } finally {
    await engine.stop()
    alert.hide()
    alert.window.destroy()
  }
}

void app.whenReady().then(check).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
