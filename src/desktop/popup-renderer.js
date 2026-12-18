const text = document.getElementById('text')
const image = document.getElementById('image')
window.alertView.prepare(async payload => {
  if (payload.imageDataUrl) {
    image.src = payload.imageDataUrl
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image')
  }
  text.textContent = payload.text
  image.hidden = !payload.imageDataUrl
  text.hidden = Boolean(payload.imageDataUrl)
  // Allow the hidden window to paint before main accepts incoming triggers.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const content = payload.imageDataUrl ? image : text
  if (!content.offsetWidth || !content.offsetHeight) throw new Error('No visible popup content')
})
