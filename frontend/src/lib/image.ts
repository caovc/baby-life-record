/** Load a File/Blob into an HTMLImageElement. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('无法读取图片'))
    img.src = src
  })
}

export async function cropSquareJPEG(
  file: Blob,
  size = 768,
  quality = 0.82,
): Promise<{ dataUrl: string; jpegBase64: string }> {
  const side = Math.max(512, Math.min(1024, size | 0))
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImage(objectUrl)
    const min = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height)
    if (!min) throw new Error('图片尺寸无效')
    const sx = ((img.naturalWidth || img.width) - min) / 2
    const sy = ((img.naturalHeight || img.height) - min) / 2
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('画布不可用')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, sx, sy, min, min, 0, 0, side, side)
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const jpegBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
    return { dataUrl, jpegBase64 }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
