const byId = id => document.getElementById(id)
const form = byId('settings')

const bridge = window.triggerDesktop
const settings = () => ({
  targetNumber: byId('targetNumber').value,
  detectionMode: byId('detectionMode').value,
  triggerType: byId('triggerType').value,
  triggerText: byId('triggerText').value,
  imagePath: byId('imagePath').value,
  popupDurationMs: Number(byId('popupDurationMs').value)
})

function lockSettings(locked) {
  form.querySelectorAll('input,select,button[type="submit"]').forEach(el => { el.disabled = locked })
  byId('stop').disabled = !locked
}

if (!bridge) {
  form.querySelectorAll('button').forEach(el => { el.disabled = true })
  byId('message').textContent = 'Open the desktop app with npm run desktop.'
} else {
  bridge.onStatus(renderStatus)
  bridge.settings().then(({ settings, autoStart }) => {
    for (const [key, value] of Object.entries(settings)) byId(key).value = value
    lockSettings(false)
    if (autoStart) form.requestSubmit()
  }).catch(showError)
}

function showError(error) {
  byId('message').textContent = error.message
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  lockSettings(true)
  try {
    await bridge.start(settings())
  } catch (error) {
    lockSettings(false)
    showError(error)
  }
})

byId('stop').addEventListener('click', () => bridge.stop().then(() => lockSettings(false)).catch(showError))
byId('test').addEventListener('click', async () => {
  try {
    await bridge.test(settings())
    byId('message').textContent = 'Local preview · count unchanged'
  } catch (error) { showError(error) }
})
byId('export').addEventListener('click', async () => {
  try { byId('message').textContent = await bridge.exportReport() }
  catch (error) { showError(error) }
})

function renderStatus(status) {
  byId('connection').textContent = status.connection
  byId('monitoring').textContent = status.monitoring ? 'yes' : 'no'
  byId('lastDetection').textContent = status.lastDetection ?? '—'
  byId('triggerCount').textContent = String(status.triggerCount)
  byId('latency').textContent = status.latestLatencyMs === undefined ? '—' : `${status.latestLatencyMs.toFixed(3)} ms`
  byId('message').textContent = status.message ?? '—'
  const qr = byId('qr')
  qr.style.display = status.qrDataUrl ? 'block' : 'none'
  if (status.qrDataUrl) qr.src = status.qrDataUrl
  else qr.removeAttribute('src')
}
