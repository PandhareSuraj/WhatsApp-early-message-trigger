// Windows x64, offline. The packaged UI uses a disposable root and simulated
// WhatsApp connections. Never access the installed profile or request a real QR.
import { strict as assert } from 'node:assert'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const electron = await import('electron')
if (!process.versions.electron) {
  const temp = await mkdtemp(join(tmpdir(), 'trigger-local-test-'))
  try {
    const run = spawnSync(electron.default, [fileURLToPath(import.meta.url), temp, resolve(process.argv[2] || '.')], {
      stdio: 'inherit', timeout: 60_000
    })
    process.exitCode = run.status ?? 1
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 })
  }
  process.exit(process.exitCode)
}
const { app, BrowserWindow, dialog } = electron

const root = resolve(process.argv[3])
const built = file => import(pathToFileURL(resolve(root, 'dist/src', file)).href)
const temp = process.argv[2]
app.setPath('userData', temp)
app.setPath('sessionData', temp)

async function check() {
  const { WhatsAppConnection } = await built('whatsapp/connection.js')
  const { preparePortableProfile } = await built('desktop/portable.js')
  const { windowsProtection, localAppRoot } = await built('desktop/windows-profile.js')
  assert.equal(localAppRoot(), join(process.env.LOCALAPPDATA, 'WhatsAppTriggerEngineLocal'))
  const profile = () => preparePortableProfile(root, temp, windowsProtection)
  const first = await profile()
  assert(!await first.hasSession())
  assert.equal((await profile()).baseDirectory, first.baseDirectory)
  const connections = []
  WhatsAppConnection.prototype.start = function (detector) {
    this.emit('status', { status: 'connecting' })
    return new Promise(resolveConnection => {
      connections.push({ detector, owner: this, complete: () => {
        this.emit('status', { status: 'open' })
        resolveConnection()
      } })
    })
  }
  let confirm = false
  dialog.showMessageBox = async () => ({ response: confirm ? 1 : 0 })
  dialog.showErrorBox = (_title, message) => { throw Error(message) }
  Object.defineProperty(app, 'isPackaged', { value: true })
  app.getAppPath = () => root
  assert.equal(app.getPath('userData'), temp)
  await built('desktop/main.js')
  const until = async test => {
    for (let i = 0; i < 120; i++) {
      if (await test()) return
      await wait(50)
    }
    throw Error('Timed out waiting for ' + test)
  }
  await until(() => connections.length === 1)
  const panel = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/control.html'))
  const run = code => panel.webContents.executeJavaScript(code)
  assert(!connections[0].detector)
  assert.equal(await run("byId('targetNumber').value"), '')
  assert(await run("byId('stop').textContent === 'Cancel linking'"))
  const simulateLink = async i => {
    const auth = await (await profile()).authLoader()
    auth.state.creds.me = { id: 'fixture@s.whatsapp.net' }
    await auth.saveCreds()
    connections[i].complete()
    await until(() => run("!byId('start').disabled && byId('monitoring').textContent === 'no'"))
    assert(await (await profile()).hasSession())
  }
  await simulateLink(0)
  await run("byId('targetNumber').value='12025550124';byId('start').click()")
  await until(() => connections.length === 2)
  assert(connections[1].detector)
  connections[1].complete()
  await until(() => run("byId('monitoring').textContent === 'yes'"))
  connections[1].owner.emit('status', { status: 'logged-out', statusCode: 401 })
  await until(() => run("byId('connection').textContent === 'stopped' && !byId('link').hidden"))
  assert(!await (await profile()).hasSession())
  assert.equal((await profile()).config.whatsapp.targetNumber, '12025550124')
  await run("byId('link').click()")
  await until(() => connections.length === 3)
  assert(!connections[2].detector)
  await simulateLink(2)
  connections[2].owner.emit('status', { status: 'logged-out', statusCode: 440 })
  await until(() => run("byId('connection').textContent === 'stopped'"))
  assert(await (await profile()).hasSession())
  await run("byId('link').click()")
  await until(() => run("!byId('link').hidden"))
  assert.equal(connections.length, 3)
  assert(await (await profile()).hasSession())
  confirm = true
  await run("byId('link').click()")
  await until(() => connections.length === 4)
  assert(!await (await profile()).hasSession())
  await run("byId('stop').click()")
  await until(() => run("byId('connection').textContent === 'stopped'"))
  console.log('Windows user + machine protection, first link, monitor, logout, replacement, cancel and relink passed')
}

void app.whenReady().then(check).then(() => app.exit(0), error => {
  console.error(error)
  app.exit(1)
})
app.on('quit', () => console.log('Test profile closed'))
