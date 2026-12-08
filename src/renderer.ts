import type { Layer, Photo, Project, Template } from './model'
import { stickers } from './stickers'

const assets = new Map<string, Promise<HTMLImageElement>>()
const grayscale = new WeakMap<HTMLImageElement, HTMLCanvasElement>()

export function loadImage(src: string) {
  let pending = assets.get(src)
  if (!pending) {
    pending = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('This image could not be decoded.'))
      image.src = src
    })
    assets.set(src, pending)
    pending.catch(() => assets.delete(src))
  }
  return pending
}

export function releaseImage(src: string) {
  assets.delete(src)
  URL.revokeObjectURL(src)
}

function blackAndWhite(image: HTMLImageElement) {
  const cached = grayscale.get(image)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const shade = 0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2]
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade
  }
  ctx.putImageData(pixels, 0, 0)
  grayscale.set(image, canvas)
  return canvas
}

function drawPhoto(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, photo: Photo,
  x: number, y: number, width: number, height: number,
) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * photo.zoom
  const w = image.naturalWidth * scale
  const h = image.naturalHeight * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.translate(x + width / 2 + photo.offsetX * (w - width) / 2, y + height / 2 + photo.offsetY * (h - height) / 2)
  if (photo.mirrored) ctx.scale(-1, 1)
  ctx.drawImage(photo.filter === 'normal' ? image : blackAndWhite(image), -w / 2, -h / 2, w, h)
  ctx.restore()
}

export function layerBounds(ctx: CanvasRenderingContext2D, layer: Layer, width: number) {
  const size = width * layer.size
  if (layer.kind === 'sticker') return { width: size, height: size }
  ctx.font = '700 ' + size + 'px ' + layer.font
  const measure = ctx.measureText(layer.text)
  return { width: Math.min(width * .9, Math.max(size, measure.width)), height: size * 1.25 }
}

function drawFrame(ctx: CanvasRenderingContext2D, project: Project, width: number, height: number) {
  ctx.fillStyle = project.frame
  ctx.fillRect(0, 0, width, height)
  if (project.pattern === 'None') return
  const step = Math.round(width / 22)
  ctx.fillStyle = '#a85b7b'
  ctx.globalAlpha = .15
  ctx.font = Math.round(step * .72) + 'px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let y = 0; y < Math.ceil(height / step); y++) {
    for (let x = 0; x < Math.ceil(width / step); x++) {
      if (project.pattern === 'Checkerboard') {
        if ((x + y) % 2 === 0) ctx.fillRect(x * step, y * step, step, step)
      } else {
        const symbol = project.pattern === 'Hearts' ? '♥' : project.pattern === 'Stars' ? '✦' : '✿'
        ctx.fillText(symbol, (x + .5) * step, (y + .5) * step)
      }
    }
  }
  ctx.globalAlpha = 1
}

export async function renderComposition(canvas: HTMLCanvasElement, template: Template, project: Project, active = () => true) {
  const [photos, decorations] = await Promise.all([
    Promise.all(project.photos.map(photo => photo && loadImage(photo.source))),
    Promise.all(project.layers.map(layer => {
      const asset = layer.kind === 'sticker' && stickers.find(sticker => sticker.id === layer.asset)
      return asset ? loadImage(asset.src) : null
    })),
  ])
  if (!active()) return
  const { width, height } = template
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  drawFrame(ctx, project, width, height)
  template.slots.forEach((slot, index) => {
    const [x, y, w, h] = [slot.x * width, slot.y * height, slot.width * width, slot.height * height]
    const photo = project.photos[index]
    const image = photos[index]
    if (photo && image) {
      drawPhoto(ctx, image, photo, x, y, w, h)
    } else {
      ctx.fillStyle = '#eee8ed'
      ctx.fillRect(x, y, w, h)
      ctx.fillStyle = '#736671'
      ctx.font = '600 ' + Math.round(width * .032) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('Photo ' + (index + 1), x + w / 2, y + h / 2)
    }
  })
  if (project.showDate && project.date) {
    const rgb = [1, 3, 5].map(start => parseInt(project.frame.slice(start, start + 2), 16))
    ctx.fillStyle = rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 > 145 ? '#483743' : '#fff7fb'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '600 ' + Math.round(width * .029) + 'px monospace'
    ctx.fillText(project.date, width / 2, height * (template.footer.y + template.footer.height / 2), width * .9)
  }
  project.layers.forEach((layer, index) => {
    ctx.save()
    ctx.translate(layer.x * width, layer.y * height)
    ctx.rotate(layer.rotation * Math.PI / 180)
    const bounds = layerBounds(ctx, layer, width)
    const decoration = decorations[index]
    if (layer.kind === 'sticker' && decoration) {
      ctx.drawImage(decoration, -bounds.width / 2, -bounds.height / 2, bounds.width, bounds.height)
    }
    if (layer.kind === 'text') {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = layer.color
      ctx.fillText(layer.text, 0, 0, bounds.width)
    }
    ctx.restore()
  })
}

export async function importImage(file: File) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const ascii = (start: number, end: number) => String.fromCharCode(...header.slice(start, end))
  const supported = (header[0] === 255 && header[1] === 216 && header[2] === 255)
    || (header[0] === 137 && ascii(1, 4) === 'PNG')
    || (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP')
  if (!supported) throw new Error(file.name + ' is unsupported. Choose a JPEG, PNG or WebP image.')
  if (file.size > 20 * 1024 * 1024) throw new Error(file.name + ' is over 20 MB. Choose a smaller image.')
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) {
      throw new Error(file.name + ' exceeds the 40 megapixel limit. Resize it and try again.')
    }
    return url
  } catch (error) {
    releaseImage(url)
    throw error
  }
}

export function captureFrame(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')!.drawImage(video, 0, 0)
  return canvasBlob(canvas, 'image/jpeg', .98)
}

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Image generation failed.'))
    }, type, quality)
  })
}
