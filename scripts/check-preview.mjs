// Windows-only offline test. Sample marker colors above a plain test surface.
// No WhatsApp session, notification action, mouse input or desktop capture is used.
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, screen } from 'electron'
import koffi from 'koffi'

const scale = process.env.TEST_PREVIEW_SCALE || '1.25'
app.commandLine.appendSwitch('force-device-scale-factor', scale)
const user = koffi.load('user32.dll')
const dc = user.func('void * __stdcall GetDC(void *)')
const release = user.func('int __stdcall ReleaseDC(void *, void *)')
const pixel = koffi.load('gdi32.dll').func('uint32_t __stdcall GetPixel(void *, int, int)')
const colorAt = ({ x, y }) => {
  const handle = dc(null)
  try {
    const bgr = pixel(handle, x, y)
    assert.notEqual(bgr, 0xffffffff)
    return ((bgr & 255) << 16) | (bgr & 0xff00) | (bgr >>> 16)
  } finally {
    release(null, handle)
  }
}

async function check() {
  const root = resolve(process.argv[2] || '.')
  const { ClickPreview, resolveClick } = await import(pathToFileURL(resolve(root, 'dist/src/desktop/click-target.js')).href)
  const display = screen.getPrimaryDisplay()
  const target = { displayId: display.id, x: 614, y: 493 }
  const { point } = resolveClick(target)
  const dip = screen.screenToDipPoint(point)
  const metric = user.func('int __stdcall GetSystemMetrics(int)')
  console.log('Physical resolution', metric(0), metric(1), 'DPI scale', display.scaleFactor, 'target', target.x, target.y)
  assert.equal(display.scaleFactor, Number(scale))
  const surface = new BrowserWindow({
    x: Math.round(dip.x) - 120, y: Math.round(dip.y) - 120, width: 240, height: 240, frame: false,
    show: false, backgroundColor: '#162639',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  const preview = new ClickPreview()
  try {
    await surface.loadURL('data:text/html,<style>body{background:%23162639}</style>')
    surface.show()
    await wait(700)
    const original = colorAt(point)
    assert.equal(original, 0x162639, 'The synthetic surface must cover the sample point')
    assert(surface.isFocused())
    await preview.show(resolve(root, 'src/desktop'), target)
    const overlay = BrowserWindow.getAllWindows().find(w => w !== surface)
    assert(overlay && overlay.isVisible() && overlay.isAlwaysOnTop() && !overlay.isFocused())
    const rect = Buffer.alloc(16)
    assert(user.func('int __stdcall GetWindowRect(uintptr_t, _Out_ void *)')(overlay.getNativeWindowHandle().readBigUInt64LE(), rect))
    const [cx, cy] = await overlay.webContents.executeJavaScript(`(() => {
      const r = document.getElementById('point').getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    })()`)
    assert(Math.abs(rect.readInt32LE(0) + cx * display.scaleFactor - point.x - 0.5) < 0.1)
    assert(Math.abs(rect.readInt32LE(4) + cy * display.scaleFactor - point.y - 0.5) < 0.1)
    const yellow = 0xffdb49
    for (let n = 0; n < 40 && colorAt(point) !== yellow; n++) await wait(50)
    assert.equal(colorAt(point), yellow, 'Crosshair center must be visible on the physical display')
    assert(surface.isFocused())
    await wait(2600)
    assert.equal(colorAt(point), yellow, 'Marker must remain visible beyond the old timeout')
    await wait(2700)
    assert(overlay.isDestroyed())
    assert.equal(colorAt(point), original)
    console.log('Crosshair at exact physical pixel, preserved focus and automatic hide passed')
  } finally {
    preview.hide()
    surface.destroy()
  }
}
void app.whenReady().then(check).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
