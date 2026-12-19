const byId = id => document.getElementById(id)
const form = byId('settings')

const bridge = window.triggerDesktop
let displays = []
let savedPosition
let savedClickPosition
let locked = false
let linking = false
const positionForm = byId('positionForm')
const xField = byId('popupX')
const yField = byId('popupY')
const selectedScreen = () => displays.find(d => d.id === Number(byId('display').value))
const popupKind = () => byId('triggerType').value
const isClick = () => popupKind() === 'click'
const currentPoint = () => ({ displayId: selectedScreen().id, x: xField.valueAsNumber, y: yField.valueAsNumber })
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
  const valid = xField.value !== '' && yField.value !== '' && x === xField.valueAsNumber && y === yField.valueAsNumber &&
    Number.isInteger(x) && Number.isInteger(y)
  byId('marker').hidden = isClick() && !valid
  byId('marker').classList.toggle('point', isClick())
  map.style.aspectRatio = display.width + ' / ' + display.height
  map.style.maxWidth = Math.min(245, 145 * display.width / display.height) + 'px'
  Object.assign(byId('marker').style, {
    left: x * 100 / display.width + '%', top: y * 100 / display.height + '%',
    width: size.width * 100 / display.width + '%', height: size.height * 100 / display.height + '%'
  })
  byId('coordinates').textContent = isClick() ? (valid ? 'X ' + x + ' · Y ' + y : 'Choose a point') : size.width + ' × ' + size.height + ' px popup'
  byId('activePopup').textContent = isClick() ? (locked ? 'Position locked' : 'Single left click') :
    (popupKind() === 'image' ? 'Image' : 'Text') + ' · ' + Number(byId('popupDurationMs').value) / 1000 + ' s'
}

function setPosition(position) {
  const size = limits()
  xField.min = size.minX
  xField.max = size.maxX
  yField.min = size.minY
  yField.max = size.maxY
  xField.value = isClick() ? (position?.x ?? '') : clamp(position?.x ?? size.centerX, size.minX, size.maxX)
  yField.value = isClick() ? (position?.y ?? '') : clamp(position?.y ?? size.centerY, size.minY, size.maxY)
  byId('limitX').textContent = size.minX + ' – ' + size.maxX
  byId('limitY').textContent = size.minY + ' – ' + size.maxY
  drawPosition()
}

function updateDisplays(available) {
  displays = available
  const click = isClick()
  const saved = click ? savedClickPosition : savedPosition
  const screen = displays.find(d => d.id === saved?.displayId) ?? displays.find(d => d.primary) ?? displays[0]
  if (!screen) return
  byId('clickWarning').hidden = !click
  byId('positionHeading').textContent = click ? 'Click position' : 'Popup position'
  byId('test').textContent = click ? 'Preview point' : 'Test trigger'
  byId('start').textContent = click ? 'Start click monitoring' : 'Start monitoring'
  for (const id of ['popupDurationMs', 'triggerText', 'imagePath']) byId(id).parentElement.hidden = click
  note(click ? 'Choose a point on the map or enter whole pixels from the top-left of this screen.' :
    'Click the screen or enter the top-left corner of the popup in pixels.')
  byId('display').replaceChildren(...displays.map((d, i) => new Option(
    (d.label || 'Screen ' + (i + 1)) + (d.primary ? ' · Primary' : '') + ' · ' +
    d.width + ' × ' + d.height + ' px · ' + Math.round(d.scale * 100) + '%', String(d.id)
  )))
  byId('display').value = String(screen.id)
  setPosition(screen.id === saved?.displayId ? saved : undefined)
  byId('applyPosition').disabled = click && locked
  if (saved && screen.id !== saved.displayId) note(click ? 'Saved screen disconnected. Select a new click point.' :
    'Saved screen disconnected. Using the primary screen.', click)
  else if (click && saved && !positionForm.checkValidity()) note('Saved point is outside the screen. Choose another point.', true)
}

function edited() {
  drawPosition()
  note(isClick() ? 'Preview the point before starting. Only incoming messages can trigger a click.' :
    'Choose Save & preview to use this position for incoming messages.')
}
for (const field of [xField, yField]) field.addEventListener('input', edited)
byId('triggerType').addEventListener('change', () => {
  updateDisplays(displays)
  lockSettings(false)
  byId('message').textContent = isClick() ? 'Click disabled until you start monitoring' : 'Ready to start monitoring'
})
function renderTarget() {
  const number = byId('targetNumber').value.replace(/\D/g, '')
  byId('target').textContent = number ? '+' + number : 'Not configured'
}
byId('targetNumber').addEventListener('input', renderTarget)
byId('popupDurationMs').addEventListener('input', drawPosition)
byId('display').addEventListener('change', () => { setPosition(); edited() })
byId('center').addEventListener('click', () => {
  if (selectedScreen()) { setPosition({ x: limits().centerX, y: limits().centerY }); edited() }
})
byId('screenMap').addEventListener('click', event => {
  const screen = selectedScreen()
  if (!screen) return
  const rect = event.currentTarget.getBoundingClientRect()
  const size = limits()
  setPosition(event.detail === 0 ? { x: size.centerX, y: size.centerY } : {
    x: Math.round((event.clientX - rect.left) * screen.width / rect.width - size.width / 2),
    y: Math.round((event.clientY - rect.top) * screen.height / rect.height - size.height / 2)
  })
  edited()
})
positionForm.addEventListener('submit', async event => {
  event.preventDefault()
  if (locked && isClick()) return
  byId('applyPosition').disabled = true
  const click = isClick()
  byId('triggerType').disabled = true
  try {
    const saved = await bridge.position(settings(), currentPoint())
    if (click) savedClickPosition = saved
    else savedPosition = saved
    setPosition(saved)
    note('Saved · X ' + saved.x + ' px, Y ' + saved.y + ' px · ' + (click ? '5-second crosshair · no click sent' : 'Preview only'))
  } catch (error) { note(error.message, true) }
  finally {
    byId('applyPosition').disabled = locked && isClick()
    byId('triggerType').disabled = locked
  }
})
const settings = () => ({
  targetNumber: byId('targetNumber').value,
  detectionMode: byId('detectionMode').value,
  triggerType: byId('triggerType').value,
  clickPosition: isClick() ? currentPoint() : undefined,
  triggerText: byId('triggerText').value,
  imagePath: byId('imagePath').value,
  popupDurationMs: Number(byId('popupDurationMs').value)
})

function lockSettings(value) {
  locked = value
  document.querySelectorAll('#options input,#options select,#start,#triggerType').forEach(el => {
    el.disabled = locked || el.parentElement.hidden
  })
  document.querySelectorAll('#positionForm input,#positionForm button,#display').forEach(el => { el.disabled = locked && (isClick() || linking) })
  drawPosition()
  byId('start').hidden = locked
  byId('link').hidden = locked
  byId('positionForm').hidden = linking
  byId('options').hidden = linking
  byId('clickWarning').hidden = linking || !isClick()
  byId('test').hidden = linking
  byId('stop').hidden = !locked
  byId('hint').hidden = !locked
  byId('options').open = !locked
  renderTarget()
}

async function linkThisPc() {
  if (locked || linking) return
  linking = true
  lockSettings(true)
  byId('test').disabled = true
  byId('stop').disabled = true
  byId('stop').textContent = 'Cancel linking'
  try {
    if (await bridge.link()) return
  } catch (error) { showError(error) }
  finally { byId('stop').disabled = false }
  finishLink()
}

function finishLink() {
  linking = false
  byId('test').disabled = false
  byId('stop').textContent = 'Stop monitoring'
  lockSettings(false)
}

byId('link').addEventListener('click', linkThisPc)

if (!bridge) {
  form.querySelectorAll('button').forEach(el => { el.disabled = true })
  byId('message').textContent = 'Open the desktop app with npm run desktop.'
} else {
  bridge.onStatus(renderStatus)
  bridge.onDisplays(updateDisplays)
  bridge.settings().then(({ settings, autoStart, displays, position, clickPosition, localProfile, firstLink }) => {
    byId('localProfile').hidden = !localProfile
    for (const [key, value] of Object.entries(settings)) byId(key).value = value
    savedPosition = position
    savedClickPosition = clickPosition
    updateDisplays(displays)
    lockSettings(false)
    byId('test').disabled = false
    byId('message').textContent = isClick() ? 'Click disabled until you start monitoring' :
      autoStart ? 'Preparing the popup…' : 'Ready to start monitoring'
    if (firstLink) void linkThisPc()
    else if (autoStart) form.requestSubmit()
  }).catch(showError)
}

function showError(error) {
  byId('message').textContent = error.message
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  if (locked || !bridge || (isClick() && !positionForm.reportValidity())) return
  const input = settings()
  lockSettings(true)
  byId('test').disabled = true
  byId('stop').disabled = true
  try {
    await bridge.start(input)
    if (input.clickPosition) savedClickPosition = input.clickPosition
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
  if (isClick() && !locked && !positionForm.reportValidity()) return
  const input = settings()
  try {
    await bridge.test(input)
    if (byId('pairing').hidden) byId('message').textContent = input.clickPosition ?
      '5-second crosshair at X ' + input.clickPosition.x + ', Y ' + input.clickPosition.y + ' · no click sent' :
      'Local ' + input.triggerType + ' preview · count unchanged'
  } catch (error) { showError(error) }
})
byId('export').addEventListener('click', async () => {
  try { byId('message').textContent = await bridge.exportReport() }
  catch (error) { showError(error) }
})

function renderStatus(status) {
  byId('connection').textContent = status.connection
  byId('connection').dataset.state = status.connection
  if (status.connection === 'stopped' || status.linked) finishLink()
  if (status.connection === 'stopped') byId('link').textContent = 'Link this PC'
  if (status.linked) {
    byId('link').textContent = 'Link again'
    byId('targetNumber').focus()
  }
  byId('stopKey').hidden = !isClick() || !locked || linking
  byId('stopKey').textContent = status.stopShortcut ? 'Press Ctrl + Shift + F8 anywhere to stop click monitoring.' :
    'Keyboard shortcut unavailable. Use Stop monitoring here.'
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
