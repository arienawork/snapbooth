import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Camera, ChevronDown, ChevronUp, Copy, ImagePlus, Palette, Redo2, RotateCcw, ScanLine, Sparkles, Trash2, Type, Undo2 } from 'lucide-react'
import { FilterOptions } from './Capture'
import { frameColors, type Layer, type Pattern, type Photo, type Project, type Template } from './model'
import { layerBounds, renderComposition } from './renderer'
import { stickers } from './stickers'

export type Commit = (modify: (previous: Project) => Project, group?: string) => void
const clamp = (number: number, min = 0, max = 1) => Math.min(max, Math.max(min, number))
const patterns: Pattern[] = ['None', 'Hearts', 'Stars', 'Checkerboard', 'Floral']
const categories = ['All', 'Cute', 'Aesthetic', 'Fun', 'Celebration', 'Retro']
const tabs = [
  { name: 'Photos', icon: ScanLine }, { name: 'Frame', icon: Palette }, { name: 'Stickers', icon: Sparkles }, { name: 'Text', icon: Type },
] as const

type CanvasEditing = {
  photo: number; layer: string | null
  activatePhoto: (index: number) => void; activateLayer: (id: string) => void
  move: (id: string, change: Partial<Layer>) => void
}

type Drag = {
  id: string; pointer: number; clientX: number; clientY: number
  x: number; y: number; width: number; height: number; moved: boolean
}

export function Composition({ template, project, editing }: { template: Template; project: Project; editing?: CanvasEditing }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [draft, setDraft] = useState<{ id: string; x: number; y: number } | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    const next = draft ? { ...project, layers: project.layers.map(layer => layer.id === draft.id ? { ...layer, ...draft } : layer) } : project
    void renderComposition(canvas.current!, template, next, () => active).then(() => {
      if (active) setError(false)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [template, project, draft, attempt])

  function start(event: PointerEvent<HTMLButtonElement>, layer: Layer) {
    if (event.button !== 0) return
    const rect = paper.current!.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: layer.id, pointer: event.pointerId, clientX: event.clientX, clientY: event.clientY, x: layer.x, y: layer.y, width: rect.width, height: rect.height, moved: false }
    editing?.activateLayer(layer.id)
  }

  function offset(event: PointerEvent<HTMLButtonElement>, current: Drag) {
    return {
      x: clamp(current.x + (event.clientX - current.clientX) / current.width),
      y: clamp(current.y + (event.clientY - current.clientY) / current.height),
    }
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || event.pointerId !== current.pointer) return
    if (!current.moved && Math.hypot(event.clientX - current.clientX, event.clientY - current.clientY) < 3) return
    current.moved = true
    setDraft({ id: current.id, ...offset(event, current) })
  }

  function end(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const current = drag.current
    if (!current || event.pointerId !== current.pointer) return
    drag.current = null
    setDraft(null)
    if (current.moved && !cancel) editing?.move(current.id, offset(event, current))
  }

  return <div className="composition-stage">
    <div ref={paper} className="composition-paper" style={{
      aspectRatio: template.width / template.height,
      '--composition-width': Math.min(500, 530 * template.width / template.height) + 'px',
    } as CSSProperties}>
      <canvas ref={canvas} width={template.width} height={template.height} role="img" aria-label={template.name + ' composition preview'} />
      {editing && template.slots.map((slot, index) => <button
        className="slot-hit" key={index} aria-label={'Edit photo ' + (index + 1)} aria-pressed={editing.photo === index && !editing.layer}
        style={{ left: slot.x * 100 + '%', top: slot.y * 100 + '%', width: slot.width * 100 + '%', height: slot.height * 100 + '%' }}
        onClick={() => editing.activatePhoto(index)} />)}
      {editing && project.layers.map(layer => {
        const at = draft?.id === layer.id ? draft : layer
        const context = canvas.current?.getContext('2d')
        const bounds = context ? layerBounds(context, layer, template.width) : { width: layer.size * template.width, height: layer.size * template.width }
        const name = layer.kind === 'text' ? layer.text || 'Caption' : stickers.find(asset => asset.id === layer.asset)?.name
        return <button key={layer.id} className="layer-hit" aria-label={'Select ' + name + ' layer'} aria-pressed={editing.layer === layer.id}
          style={{ left: at.x * 100 + '%', top: at.y * 100 + '%', width: bounds.width / template.width * 100 + '%',
            height: bounds.height / template.height * 100 + '%', transform: 'translate(-50%, -50%) rotate(' + layer.rotation + 'deg)' }}
          onClick={() => editing.activateLayer(layer.id)} onPointerDown={event => start(event, layer)} onPointerMove={move}
          onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)} onLostPointerCapture={event => end(event, true)}
          onKeyDown={event => {
            const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
            const direction = moves[event.key]
            if (!direction) return
            event.preventDefault()
            const step = event.shiftKey ? .05 : .01
            editing.move(layer.id, { x: clamp(layer.x + direction[0] * step), y: clamp(layer.y + direction[1] * step) })
          }} />
      })}
    </div>
    {error && <p className="error" role="alert">The preview could not be drawn. <button className="text-button" onClick={() => setAttempt(attempt + 1)}>Retry preview</button></p>}
  </div>
}

function Slider({ label, value, min, max, step = 1, unit = '', change }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; change: (value: number) => void
}) {
  return <label className="slider"><span>{label}<output>{Math.round(value * 100) / 100}{unit}</output></span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={event => change(Number(event.target.value))} />
  </label>
}

function LayerControls({ layer, layers, modify, update }: { layer: Layer; layers: Layer[]; modify: (layers: Layer[]) => void; update: (changes: Partial<Layer>, group?: string) => void }) {
  const index = layers.findIndex(item => item.id === layer.id)
  function reorder(direction: number) {
    const next = [...layers]
    next[index] = layers[index + direction]
    next[index + direction] = layers[index]
    modify(next)
  }
  return <div className="layer-controls">
    <h3>{layer.kind === 'text' ? 'Edit caption' : 'Adjust sticker'}</h3>
    {layer.kind === 'text' && <>
      <label className="field">Caption<input type="text" maxLength={80} value={layer.text} onChange={event => update({ text: event.target.value }, 'caption')} /></label>
      <div className="control-pair"><label className="field">Font<select value={layer.font} onChange={event => update({ font: event.target.value })}>
        <option value="sans-serif">Sans serif</option><option value="Georgia, serif">Serif</option><option value="monospace">Monospace</option>
      </select></label><label className="field">Text colour<input type="color" value={layer.color} onChange={event => update({ color: event.target.value }, 'text-colour')} /></label></div>
    </>}
    <Slider label="Size" value={Math.round(layer.size * 100)} min={layer.kind === 'sticker' ? 5 : 2} max={layer.kind === 'sticker' ? 65 : 25} unit="%" change={value => update({ size: value / 100 }, 'size')} />
    <Slider label="Rotation" value={layer.rotation} min={-180} max={180} unit="°" change={value => update({ rotation: value }, 'rotation')} />
    <Slider label="Horizontal position" value={Math.round(layer.x * 100)} min={0} max={100} unit="%" change={value => update({ x: value / 100 }, 'x')} />
    <Slider label="Vertical position" value={Math.round(layer.y * 100)} min={0} max={100} unit="%" change={value => update({ y: value / 100 }, 'y')} />
    <div className="icon-row">
      <button className="icon-button" title="Duplicate layer" aria-label="Duplicate layer" onClick={() => modify([...layers, { ...layer, id: crypto.randomUUID(), x: clamp(layer.x + .04), y: clamp(layer.y + .04) }])}><Copy size={17} /></button>
      <button className="icon-button" title="Bring forward" aria-label="Bring forward" disabled={index >= layers.length - 1} onClick={() => reorder(1)}><ChevronUp size={19} /></button>
      <button className="icon-button" title="Send backward" aria-label="Send backward" disabled={index <= 0} onClick={() => reorder(-1)}><ChevronDown size={19} /></button>
      <button className="icon-button" title="Delete layer" aria-label="Delete layer" onClick={() => modify(layers.filter(item => item.id !== layer.id))}><Trash2 size={17} /></button>
    </div>
  </div>
}

export function Editor({ project, template, commit, undo, redo, canUndo, canRedo, capture, preview }: {
  project: Project; template: Template; commit: Commit; undo: () => void; redo: () => void
  canUndo: boolean; canRedo: boolean; capture: (index: number | null, mode: 'camera' | 'upload') => void
  preview: () => void
}) {
  const [tab, setTab] = useState<typeof tabs[number]['name']>('Photos')
  const [category, setCategory] = useState('All')
  const [photoIndex, selectPhoto] = useState(0)
  const [layerId, selectLayer] = useState<string | null>(null)
  const [scope, setScope] = useState('all')
  const activeIndex = Math.min(photoIndex, project.photos.length - 1)
  const photo = project.photos[activeIndex]
  const layer = project.layers.find(item => item.id === layerId)
  const allFilter = project.photos.every(item => !item || item.filter === project.photos.find(Boolean)?.filter)
    ? project.photos.find(Boolean)?.filter : undefined
  const empty = project.photos.filter(item => !item).length

  function addLayer(newLayer: Layer) {
    commit(previous => ({ ...previous, layers: [...previous.layers, newLayer] }))
    selectLayer(newLayer.id)
  }

  function changeLayer(id: string, changes: Partial<Layer>, group?: string) {
    commit(previous => ({
      ...previous, layers: previous.layers.map(item => item.id === id ? { ...item, ...changes } as Layer : item),
    }), group ? id + group : undefined)
  }

  function changePhoto(changes: Partial<Photo>, group?: string) {
    commit(previous => ({
      ...previous, photos: previous.photos.map((item, index) => index === activeIndex && item ? { ...item, ...changes } : item),
    }), group ? 'photo-' + activeIndex + group : undefined)
  }

  function reorderPhoto(direction: number) {
    commit(previous => {
      const photos = [...previous.photos]
      const moved = photos[activeIndex]
      photos[activeIndex] = photos[activeIndex + direction]
      photos[activeIndex + direction] = moved
      return { ...previous, photos }
    })
    selectPhoto(activeIndex + direction)
  }

  function activateLayer(id: string) {
    selectLayer(id)
    setTab(project.layers.find(item => item.id === id)?.kind === 'text' ? 'Text' : 'Stickers')
  }

  function changeProject(changes: Partial<Project>, group?: string) {
    commit(previous => ({ ...previous, ...changes }), group)
  }

  function layerControls(kind: Layer['kind']): ReactNode {
    const matches = project.layers.filter(item => item.kind === kind)
    if (!matches.length) return null
    return <>
      <label className="field layer-select">{kind === 'text' ? 'Captions' : 'Placed stickers'}<select value={layer?.kind === kind ? layer.id : ''} onChange={event => selectLayer(event.target.value || null)}>
        <option value="">Select a layer</option>
        {matches.map((item, index) => <option value={item.id} key={item.id}>{(index + 1) + '. ' + (item.kind === 'text' ? item.text || 'Caption' : stickers.find(asset => asset.id === item.asset)?.name)}</option>)}
      </select></label>
      {layer?.kind === kind && <LayerControls layer={layer} layers={project.layers} update={(changes, group) => changeLayer(layer.id, changes, group)} modify={layers => {
        if (layers.length > project.layers.length) selectLayer(layers.at(-1)!.id)
        if (!layers.some(item => item.id === layer.id)) selectLayer(null)
        changeProject({ layers })
      }} />}
    </>
  }

  return <>
    <div className="editor-grid">
      <div className="panel composition-panel">
        <div className="panel-heading composition-heading"><div><h2>{template.name}</h2><p>{template.width} × {template.height} px</p></div>
          <div className="icon-row">
            <button className="icon-button" title="Undo" aria-label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={18} /></button>
            <button className="icon-button" title="Redo" aria-label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={18} /></button>
          </div>
        </div>
        <Composition project={project} template={template} editing={{
          photo: activeIndex, layer: layer?.id ?? null, activatePhoto: index => { selectPhoto(index); selectLayer(null); setTab('Photos') },
          activateLayer, move: changeLayer,
        }} />
        <div className="composition-actions">
          <button className="button primary" onClick={preview} disabled={!!empty}>Preview &amp; download <ArrowRight size={18} /></button>
        </div>
        {!!empty && <p className="inline-note">Add {empty} more {empty === 1 ? 'photo' : 'photos'} to preview your design. <button className="text-button" onClick={() => capture(null, 'upload')}>Fill empty slots</button></p>}
      </div>
      <aside className="panel editor-tools">
        <div className="editor-tabs" role="group" aria-label="Editing tools">
          {tabs.map(({ name, icon: Icon }) => <button key={name} aria-pressed={tab === name} onClick={() => {
            setTab(name)
            if (name === 'Photos') selectLayer(null)
          }}><Icon size={17} />{name}</button>)}
        </div>
        {tab === 'Photos' && <div className="tool-body">
          <h2>Photo adjustments</h2>
          <label className="field">Selected photo<select value={activeIndex} onChange={event => selectPhoto(Number(event.target.value))}>
            {project.photos.map((item, index) => <option key={index} value={index}>Photo {index + 1}{item ? '' : ' · empty'}</option>)}
          </select></label>
          <div className="control-pair">
            <button className="button secondary" onClick={() => capture(activeIndex, 'upload')}><ImagePlus size={17} /> {photo ? 'Replace' : 'Upload'}</button>
            <button className="button secondary" onClick={() => capture(activeIndex, 'camera')}><Camera size={17} /> {photo ? 'Retake' : 'Take photo'}</button>
          </div>
          <fieldset><legend>Filter</legend><FilterOptions value={scope === 'all' ? allFilter : photo?.filter} update={filter => {
            commit(previous => ({
              ...previous, photos: previous.photos.map((item, index) => item && (scope === 'all' || index === activeIndex) ? { ...item, filter } : item),
            }))
          }} /><label className="check"><input type="checkbox" checked={scope === 'all'} onChange={event => setScope(event.target.checked ? 'all' : 'one')} /> Apply filter to all photos</label></fieldset>
          {photo && <>
            <Slider label="Zoom" value={photo.zoom} min={1} max={3} step={.01} unit="×" change={zoom => changePhoto({ zoom }, 'zoom')} />
            <Slider label="Crop horizontally" value={Math.round(photo.offsetX * 100)} min={-100} max={100} unit="%" change={value => changePhoto({ offsetX: value / 100 }, 'crop-x')} />
            <Slider label="Crop vertically" value={Math.round(photo.offsetY * 100)} min={-100} max={100} unit="%" change={value => changePhoto({ offsetY: value / 100 }, 'crop-y')} />
            <button className="text-button" onClick={() => changePhoto({ zoom: 1, offsetX: 0, offsetY: 0, filter: 'normal' })}><RotateCcw size={15} /> Reset adjustments</button>
          </>}
          <div className="control-pair"><button className="button secondary" disabled={activeIndex === 0} onClick={() => reorderPhoto(-1)}><ArrowUp size={17} /> Move earlier</button>
            <button className="button secondary" disabled={activeIndex === project.photos.length - 1} onClick={() => reorderPhoto(1)}><ArrowDown size={17} /> Move later</button></div>
        </div>}
        {tab === 'Frame' && <div className="tool-body">
          <h2>Frame style</h2><fieldset><legend>Frame colour</legend><div className="swatches">
            {frameColors.map(([name, value]) => <button key={value} aria-label={name + ' frame'} title={name} aria-pressed={project.frame === value} style={{ background: value }} onClick={() => changeProject({ frame: value })} />)}
          </div></fieldset>
          <label className="field colour-field">Custom colour <input type="color" value={project.frame} onChange={event => changeProject({ frame: event.target.value }, 'frame-colour')} /></label>
          <label className="field">Frame pattern<select value={project.pattern} onChange={event => changeProject({ pattern: event.target.value as Pattern })}>
            {patterns.map(pattern => <option key={pattern}>{pattern}</option>)}
          </select></label>
          <label className="check"><input type="checkbox" checked={project.showDate} onChange={event => changeProject({ showDate: event.target.checked })} /> Show date stamp</label>
          {project.showDate && <label className="field">Date text<input maxLength={32} value={project.date} onChange={event => changeProject({ date: event.target.value }, 'date')} /></label>}
        </div>}
        {tab === 'Stickers' && <div className="tool-body">
          <h2>Sticker library</h2><p>Tap a sticker to add it, then drag it into place.</p>
          <div className="chips" role="group" aria-label="Sticker category">
            {categories.map(item => <button key={item} aria-pressed={item === category} onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <div className="sticker-grid">
            {stickers.filter(item => category === 'All' || item.category === category).map(item => <button key={item.id} aria-label={'Add ' + item.name + ' sticker'} title={item.name} onClick={() => {
              const shift = project.layers.length % 5 * .035
              addLayer({ kind: 'sticker', id: crypto.randomUUID(), asset: item.id, x: .43 + shift, y: .44 + shift, size: .22, rotation: 0 })
            }}><img src={item.src} alt="" /></button>)}
          </div>{layerControls('sticker')}
        </div>}
        {tab === 'Text' && <div className="tool-body">
          <h2>Captions</h2><p>Add a name, a date or a memory worth keeping.</p>
          <button className="button secondary full" onClick={() => addLayer({ kind: 'text', id: crypto.randomUUID(), text: 'A little memory', x: .5, y: template.footer.y + template.footer.height / 2, size: .065, rotation: 0, font: 'sans-serif', color: '#a54563' })}><Type size={18} /> Add caption</button>
          {layerControls('text')}
        </div>}
      </aside>
    </div>
  </>
}
