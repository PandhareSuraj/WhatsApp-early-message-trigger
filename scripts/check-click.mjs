// Windows-only offline smoke test. Never use a live socket or coordinates from any profile.
import { strict as assert } from 'node:assert'
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, screen } from 'electron'
import koffi from 'koffi'

async function check() {
  const root = resolve(process.argv[2] || '.')
  const built = file => import(pathToFileURL(resolve(root, 'dist/src', file)).href)
  const { loadConfig } = await built('config.js')
  const { WhatsAppTriggerEngine } = await built('core/engine.js')
  const { TriggerEngine } = await built('triggers/trigger-engine.js')
  const { prepareClick, ClickPreview, resolveClick } = await built('desktop/click-target.js')
  const { config } = await loadConfig('config.example.json')
  const display = screen.getPrimaryDisplay()
  const win = new BrowserWindow({
    width: 384, height: 220, show: false, frame: false, alwaysOnTop: true, resizable: false,
    backgroundColor: '#14222b', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  const preview = new ClickPreview()
  let engine
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`
      <style>body{color:white;font:16px Segoe UI;text-align:center;padding:20px}</style>
      Offline left-click test
      <script>window.hits=[];addEventListener('click', e=>hits.push([e.button,e.clientX,e.clientY,e.isTrusted]))</script>`))
    win.center()
    win.show()
    win.focus()
    await wait(400)
    const bounds = win.getContentBounds()
    const expected = { x: 157, y: 127 }
    const screenPoint = screen.dipToScreenPoint({ x: bounds.x + expected.x, y: bounds.y + expected.y })
    const origin = screen.dipToScreenPoint({ x: display.bounds.x, y: display.bounds.y })
    const position = { displayId: display.id, x: screenPoint.x - origin.x, y: screenPoint.y - origin.y }
    config.trigger.type = 'click'
    config.trigger.clickPosition = position
    assert.deepEqual(resolveClick(position).point, screenPoint)
    await preview.show(resolve(root, 'src/desktop'), position)
    await wait(300)
    const mark = BrowserWindow.getAllWindows().find(w => w !== win && w.isVisible())
    assert(mark && !mark.isFocused())
    const center = await mark.webContents.executeJavaScript(`(() => {
      const r = document.getElementById("point").getBoundingClientRect()
      return {x:r.left+r.width/2, y:r.top+r.height/2}
    })()`)
    const rect = Buffer.alloc(16)
    const getRect = koffi.load('user32.dll').func('int __stdcall GetWindowRect(uintptr_t, _Out_ void *)')
    assert(getRect(mark.getNativeWindowHandle().readBigUInt64LE(), rect))
    const corner = { x: rect.readInt32LE(0), y: rect.readInt32LE(4) }
    for (const axis of ['x', 'y']) assert(Math.abs(corner[axis] + center[axis] * display.scaleFactor - screenPoint[axis]) < 1)
    preview.hide()
    const hits = () => win.webContents.executeJavaScript('window.hits')
    assert.deepEqual(await hits(), [])
    const user = koffi.load('user32.dll')
    const windowAt = user.func('uintptr_t __stdcall WindowFromPoint(int64_t)')
    const ancestor = user.func('uintptr_t __stdcall GetAncestor(uintptr_t, uint32_t)')
    const handle = win.getNativeWindowHandle().readBigUInt64LE()
    function ownsPoint() {
      const { x, y } = screenPoint
      const hwnd = windowAt((BigInt(y) << 32n) | BigInt.asUintN(32, BigInt(x)))
      return win.isFocused() && BigInt(ancestor(hwnd, 2)) === handle
    }
    const action = await prepareClick(position, ownsPoint)
    const results = []
    const ev = new EventEmitter()
    engine = new WhatsAppTriggerEngine(config, new TriggerEngine(action, { onResult: (_, r) => results.push(r) }))
    await engine.start({ ev, signalRepository: { lidMapping: { getPNForLID: async () => null } } })
    const msg = { key: { id: 'test', fromMe: false, remoteJid: config.whatsapp.targetNumber + '@s.whatsapp.net' },
      message: { conversation: 'synthetic' } }
    assert(ownsPoint(), 'Test window is obscured. No click sent.')
    ev.emit('messages.upsert', { type: 'notify', messages: [msg, msg, { ...msg, key: { ...msg.key, id: 'out', fromMe: true } }] })
    await wait(350)
    assert.equal(results.length, 1)
    assert.ifError(results[0].error)
    const clicks = await hits()
    console.log('Test window received', clicks, 'at scale', display.scaleFactor)
    assert.equal(clicks.length, 1)
    const [[button, x, y, trusted]] = clicks
    assert.equal(button, 0)
    assert.equal(trusted, true)
    assert(Math.abs(x - expected.x) <= 1 && Math.abs(y - expected.y) <= 1)
    console.log('Passed preview, sender filter, deduplication and Windows left click')
  } finally {
    await engine?.stop()
    preview.hide()
    win.destroy()
  }
}

void app.whenReady().then(check).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
