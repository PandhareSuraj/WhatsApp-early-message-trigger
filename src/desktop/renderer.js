const byId = id => document.getElementById(id)
const form = byId('settings')

const bridge = window.triggerDesktop
let displays = []
let savedPosition
const positionForm = byId('positionForm')
const xField = byId('popupX')
const yField = byId('popupY')
const selectedScreen = () => displays.find(d => d.id === Number(byId('display').value))
const popupKind = () => byId('triggerType').value
const limits = () => selectedScreen()[popupKind()]
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function note(text, error = false) {
  byId('positionNote').textContent = text
  byId('positionNote').dataset.error = String(error)
}

function drawPosition() {
  const display = selectedScreen()
  if (!display) return
  const size = limits()
  const x = clamp(Number(xField.value), size.minX, size.maxX)
  const y = clamp(Number(yField.value), size.minY, size.maxY)
  const map = byId('screenMap')
  map.style.aspectRatio = display.width + ' / ' + display.height
  map.style.maxWidth = Math.min(245, 145 * display.width / display.height) + 'px'
  Object.assign(byId('marker').style, {
    left: x * 100 / display.width + '%', top: y * 100 / display.height + '%',
    width: size.width * 100 / display.width + '%', height: size.height * 100 / display.height + '%'
  })
  byId('coordinates').textContent = size.width + ' × ' + size.height + ' px popup'
  byId('activePopup').textContent = (popupKind() === 'image' ? 'Image' : 'Text') + ' · ' + Number(byId('popupDurationMs').value) / 1000 + ' s'
}

function setPosition(position) {
  const size = limits()
  xField.min = size.minX
  xField.max = size.maxX
  yField.min = size.minY
  yField.max = size.maxY
  xField.value = clamp(position?.x ?? size.centerX, size.minX, size.maxX)
  yField.value = clamp(position?.y ?? size.centerY, size.minY, size.maxY)
  byId('limitX').textContent = size.minX + ' – ' + size.maxX
  byId('limitY').textContent = size.minY + ' – ' + size.maxY
  drawPosition()
}

function updateDisplays(available) {
  displays = available
  const screen = displays.find(d => d.id === savedPosition?.displayId) ?? displays.find(d => d.primary) ?? displays[0]
  if (!screen) return
  byId('display').replaceChildren(...displays.map((d, i) => new Option(
    (d.label || 'Screen ' + (i + 1)) + (d.primary ? ' · Primary' : '') + ' · ' +
    d.width + ' × ' + d.height + ' px · ' + Math.round(d.scale * 100) + '%', String(d.id)
  )))
  byId('display').value = String(screen.id)
  setPosition(screen.id === savedPosition?.displayId ? savedPosition : undefined)
  byId('applyPosition').disabled = false
  if (savedPosition && screen.id !== savedPosition.displayId) note('Saved screen disconnected. Using the primary screen.')
}

function edited() {
  drawPosition()
  note('Choose Save & preview to use this position for incoming messages.')
}
for (const field of [xField, yField]) field.addEventListener('input', edited)
byId('triggerType').addEventListener('change', () => updateDisplays(displays))
byId('popupDurationMs').addEventListener('input', drawPosition)
byId('display').addEventListener('change', () => { setPosition(); edited() })
byId('center').addEventListener('click', () => { if (selectedScreen()) { setPosition(); edited() } })
byId('screenMap').addEventListener('click', event => {
  const screen = selectedScreen()
  if (!screen) return
  const rect = event.currentTarget.getBoundingClientRect()
  const size = limits()
  setPosition(event.detail === 0 ? undefined : {
    x: Math.round((event.clientX - rect.left) * screen.width / rect.width - size.width / 2),
    y: Math.round((event.clientY - rect.top) * screen.height / rect.height - size.height / 2)
  })
  edited()
})
positionForm.addEventListener('submit', async event => {
  event.preventDefault()
  byId('applyPosition').disabled = true
  try {
    savedPosition = await bridge.position(settings(), {
      displayId: selectedScreen().id, x: xField.valueAsNumber, y: yField.valueAsNumber
    })
    setPosition(savedPosition)
    note('Saved · X ' + savedPosition.x + ' px, Y ' + savedPosition.y + ' px · Preview only')
  } catch (error) { note(error.message, true) }
  finally { byId('applyPosition').disabled = false }
})
const settings = () => ({
  targetNumber: byId('targetNumber').value,
  detectionMode: byId('detectionMode').value,
  triggerType: byId('triggerType').value,
  triggerText: byId('triggerText').value,
  imagePath: byId('imagePath').value,
  popupDurationMs: Number(byId('popupDurationMs').value)
})

function lockSettings(locked) {
  document.querySelectorAll('#options input,#options select,#start').forEach(el => { el.disabled = locked })
  byId('start').hidden = locked
  byId('stop').hidden = !locked
  byId('hint').hidden = !locked
  byId('options').open = !locked
  byId('target').textContent = '+' + byId('targetNumber').value.replace(/\D/g, '')
}

if (!bridge) {
  form.querySelectorAll('button').forEach(el => { el.disabled = true })
  byId('message').textContent = 'Open the desktop app with npm run desktop.'
} else {
  bridge.onStatus(renderStatus)
  bridge.onDisplays(updateDisplays)
  bridge.settings().then(({ settings, autoStart, displays, position }) => {
    for (const [key, value] of Object.entries(settings)) byId(key).value = value
    savedPosition = position
    updateDisplays(displays)
    lockSettings(false)
    byId('test').disabled = false
    byId('message').textContent = autoStart ? 'Preparing the popup…' : 'Ready to start monitoring'
    if (autoStart) form.requestSubmit()
  }).catch(showError)
}

function showError(error) {
  byId('message').textContent = error.message
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  lockSettings(true)
  byId('test').disabled = true
  byId('stop').disabled = true
  try {
    await bridge.start(settings())
  } catch (error) {
    lockSettings(false)
    showError(error)
  } finally {
    byId('test').disabled = false
    byId('stop').disabled = false
  }
})

byId('stop').addEventListener('click', async () => {
  byId('stop').disabled = true
  try { await bridge.stop() } catch (error) { showError(error) }
  finally { byId('stop').disabled = false }
})
byId('test').addEventListener('click', async () => {
  try {
    await bridge.test(settings())
    if (byId('pairing').hidden) byId('message').textContent = 'Local ' + popupKind() + ' preview · count unchanged'
  } catch (error) { showError(error) }
})
byId('export').addEventListener('click', async () => {
  try { byId('message').textContent = await bridge.exportReport() }
  catch (error) { showError(error) }
})

function renderStatus(status) {
  byId('connection').textContent = status.connection
  byId('connection').dataset.state = status.connection
  if (status.connection === 'stopped') lockSettings(false)
  byId('monitoring').textContent = status.monitoring ? 'yes' : 'no'
  byId('lastDetection').textContent = status.lastDetection ?? '—'
  byId('triggerCount').textContent = String(status.triggerCount)
  byId('latency').textContent = status.latestLatencyMs === undefined ? '—' : `${status.latestLatencyMs.toFixed(3)} ms`
  byId('export').disabled = !status.triggerCount
  byId('message').textContent = status.message ?? 'Ready to start monitoring'
  const qr = byId('qr')
  byId('pairing').hidden = !status.qrDataUrl
  if (status.qrDataUrl) qr.src = status.qrDataUrl
  else qr.removeAttribute('src')
}
