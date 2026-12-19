// Exercise the real renderer and IPC against an isolated profile and an offline connection.
import { strict as assert } from 'node:assert'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { app, BrowserWindow, screen, globalShortcut } from 'electron'
import { WhatsAppConnection } from '../dist/src/whatsapp/connection.js'

async function check() {
  const dir = await mkdtemp(join(tmpdir(), 'trigger-panel-test-'))
  const configPath = join(dir, 'config.json')
  const sample = JSON.parse(await readFile('config.example.json', 'utf8'))
  const displayId = screen.getPrimaryDisplay().id
  sample.trigger.type = 'click'
  sample.trigger.clickPosition = { displayId, x: 75, y: 95 }
  sample.trigger.popupPosition = { displayId, x: 30, y: 54 }
  await writeFile(configPath, JSON.stringify(sample))
  process.argv.push('--monitor-config=' + configPath, '--monitor')
  let starts = 0
  WhatsAppConnection.prototype.start = async function () {
    starts++
    this.emit('status', { status: 'open' })
  }
  try {
    await import('../dist/src/desktop/main.js')
    let panel
    for (let n = 0; n < 80 && !panel; n++) {
      await wait(100)
      panel = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/control.html') && w.isVisible())
    }
    assert(panel)
    const run = code => panel.webContents.executeJavaScript(code)
    const until = async condition => {
      for (let n = 0; n < 80; n++) {
        if (await run(condition)) return
        await wait(50)
      }
      throw new Error(condition + ' failed. Panel reported ' + await run("byId('message').textContent"))
    }
    await until("!byId('start').disabled && isClick()")
    assert.equal(starts, 0, 'A saved click action must not start itself')
    assert.deepEqual(await run('currentPoint()'), sample.trigger.clickPosition)
    await run("xField.value=xField.max*1+1; byId('start').click()")
    await wait(100)
    assert.equal(starts, 0)
    await run("byId('targetNumber').value=''; xField.value=614; yField.value=493; edited(); byId('test').click()")
    await until("byId('message').textContent.includes('X 614, Y 493') && byId('message').textContent.includes('no click sent')")
    const marker = () => BrowserWindow.getAllWindows().find(win => win.isVisible() && win.webContents.getURL().endsWith('/click-preview.html'))
    assert(marker())
    const firstMarker = marker()
    await run("xField.value=87; yField.value=102; edited(); byId('applyPosition').click()")
    await until("byId('positionNote').textContent.startsWith('Saved')")
    assert(firstMarker.isDestroyed() && marker())
    assert.equal(starts, 0)
    await run("byId('targetNumber').value='12025550123'")
    const saved = JSON.parse(await readFile(configPath, 'utf8')).trigger
    assert.deepEqual(saved.clickPosition, { displayId, x: 87, y: 102 })
    assert.deepEqual(saved.popupPosition, sample.trigger.popupPosition)
    const change = mode => run("byId('triggerType').value='" + mode + "';byId('triggerType').dispatchEvent(new Event('change'))")
    await change('image')
    assert.equal(await run("byId('clickWarning').hidden && byId('test').textContent === 'Test trigger'"), true)
    await change('click')
    assert.deepEqual(await run('currentPoint()'), saved.clickPosition)
    if (process.argv.includes('--snapshot')) {
      await wait(100)
      await writeFile('dist/click-panel.png', (await panel.webContents.capturePage()).toPNG())
    }
    await run("byId('start').click()")
    await until("byId('monitoring').textContent === 'yes' && !byId('stop').disabled")
    assert.equal(starts, 1)
    assert(await run("xField.disabled && byId('display').disabled && byId('triggerType').disabled"))
    await run("byId('test').click()")
    await until("byId('message').textContent.includes('no click sent')")
    assert.equal(await run("byId('triggerCount').textContent"), '0')
    screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['bounds'])
    await until("byId('connection').textContent === 'stopped' && !xField.disabled")
    assert(!globalShortcut.isRegistered('Control+Shift+F8'))
    await run("byId('start').click()")
    await until("byId('monitoring').textContent === 'yes' && !byId('stop').disabled")
    await run("byId('stop').click()")
    await until("byId('connection').textContent === 'stopped' && !byId('start').disabled")
    assert.equal(starts, 2)
    console.log('Control panel passed startup, validation, position persistence, preview, display-change stop and manual stop')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

void app.whenReady().then(check).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
