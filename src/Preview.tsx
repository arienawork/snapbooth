import { useEffect, useState } from 'react'
import { ArrowLeft, Download, RotateCcw } from 'lucide-react'
import { Composition } from './Editor'
import { canvasBlob, renderComposition } from './renderer'
import type { Project, Template } from './model'

function filename(extension: string) {
  const date = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(pad).join('-')
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('')
  return 'snapbooth-' + day + '-' + time + '.' + extension
}

const formats = ['png', 'jpeg'] as const
type Format = typeof formats[number]
type ImageFile = { url: string; name: string }
type Exports = Partial<Record<Format, ImageFile>>

export function Preview({ project, template, edit, reset }: { project: Project; template: Template; edit: () => void; reset: () => void }) {
  const [format, setFormat] = useState<Format>('png')
  const [files, setFiles] = useState<Exports | null>(null)
  const [attempt, setAttempt] = useState(0)
  const complete = project.photos.every(Boolean)
  const image = files?.[format]
  const busy = complete && !files

  useEffect(() => {
    if (!complete) return
    let active = true
    const urls: string[] = []

    async function prepareImages() {
      try {
        const canvas = document.createElement('canvas')
        await renderComposition(canvas, template, project, () => active)
        if (!active) return

        const prepared: Exports = {}
        await Promise.allSettled(formats.map(async kind => {
          const type = 'image/' + kind
          const blob = await canvasBlob(canvas, type, kind === 'jpeg' ? .95 : undefined)
          if (!active || blob.type !== type) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          prepared[kind] = { url, name: filename(kind === 'jpeg' ? 'jpg' : kind) }
        }))
        if (active) setFiles(prepared)
      } catch {
        if (active) setFiles({})
      }
    }

    void prepareImages()
    return () => {
      active = false
      urls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [attempt, complete, project, template])

  function retry() {
    setFiles(null)
    setAttempt(value => value + 1)
  }

  return <div className="editor-grid download-grid">
    <div className="panel composition-panel">
      <div className="panel-heading composition-heading"><div><h2>{template.name}</h2><p>{template.width} × {template.height} px</p></div></div>
      <Composition project={project} template={template} />
    </div>
    <aside className="panel download-panel">
      <div className="stage-icon"><Download size={24} /></div>
      <h2>Take it with you</h2>
      <p>Save your photobooth creation as a full-resolution image.</p>
      <fieldset><legend>File format</legend><div className="segments">
        {formats.map(kind => <button key={kind} aria-pressed={format === kind} onClick={() => setFormat(kind)}>{kind.toUpperCase()}</button>)}
      </div></fieldset>
      {image
        ? <a className="button primary full" href={image.url} download={image.name}><Download size={19} /> Download image</a>
        : <button className="button primary full" disabled><Download size={19} /> {busy ? 'Preparing image…' : 'Download image'}</button>}
      {busy && <p className="inline-note" role="status">Preparing your full-resolution image.</p>}
      {!complete && <p className="inline-note">Fill every photo slot before downloading.</p>}
      {complete && files && !image && <div role="alert" className="error">
        <p>The image could not be generated. Try again or choose the other format.</p>
        <button className="text-button" onClick={retry}>Retry export</button>
      </div>}
      <div className="download-actions"><button className="button secondary" onClick={edit}><ArrowLeft size={17} /> Back to edit</button>
        <button className="button secondary" onClick={reset}><RotateCcw size={16} /> Start over</button></div>
    </aside>
  </div>
}
