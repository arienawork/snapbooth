export type Filter = 'normal' | 'black-and-white'
export type Slot = { x: number; y: number; width: number; height: number }
export type Template = {
  name: string; width: number; height: number; slots: Slot[]; footer: Slot
}

const width = 600
const height = 1800
const margin = 37
const gap = 22
const footerHeight = 132
const slotHeight = (height - margin - footerHeight - 3 * gap) / 4

export const classicStrip: Template = {
  name: 'Classic Strip',
  width,
  height,
  slots: Array.from({ length: 4 }, (_, index) => ({
    x: margin / width,
    y: (margin + index * (slotHeight + gap)) / height,
    width: (width - margin * 2) / width,
    height: slotHeight / height,
  })),
  footer: { x: margin / width, y: 1 - footerHeight / height, width: 1 - margin * 2 / width, height: footerHeight / height },
}

export type Photo = {
  id: string; source: string; filter: Filter; zoom: number
  offsetX: number; offsetY: number; mirrored: boolean
}
export type StickerLayer = {
  kind: 'sticker'; id: string; asset: string; x: number; y: number; size: number; rotation: number
}
export type TextLayer = {
  kind: 'text'; id: string; text: string; x: number; y: number; size: number; rotation: number
  font: string; color: string
}
export type Layer = StickerLayer | TextLayer
export type Pattern = 'None' | 'Hearts' | 'Stars' | 'Checkerboard' | 'Floral'
export type Project = {
  photos: (Photo | null)[]; layers: Layer[]; frame: string
  pattern: Pattern; date: string; showDate: boolean
}

export const today = () => new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

export const newProject = (): Project => ({
  photos: classicStrip.slots.map(() => null), layers: [], frame: '#ffffff',
  pattern: 'None', date: today(), showDate: false,
})

export const createPhoto = (source: string, filter: Filter, mirrored = false): Photo => ({
  id: crypto.randomUUID(), source, filter, mirrored, zoom: 1, offsetX: 0, offsetY: 0,
})
export const frameColors = [
  ['White', '#ffffff'], ['Black', '#252329'], ['Cream', '#fff3db'], ['Pastel pink', '#f7cedb'],
  ['Lavender', '#dcd4f5'], ['Baby blue', '#d3e9fb'], ['Mint green', '#d1ebdb'], ['Beige', '#dfc9b6'],
]
