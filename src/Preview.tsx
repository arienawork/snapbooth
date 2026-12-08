import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, RotateCcw, Share2 } from 'lucide-react'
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

export function Preview({ project, template, edit, reset }: { project: Project; template: Template; edit: () => void; reset: () => void }) {
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [download, setDownload] = useState<{ url: string; file: File } | null>(null)
  const currentUrl = useRef('')
  const alive = useRef(true)
  const complete = project.photos.every(Boolean)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current)
    }
  }, [])

  async function saveImage() {
    if (!complete || busy) return
    setError('')
    setBusy(true)
    try {
      const canvas = document.createElement('canvas')
      await renderComposition(canvas, template, project)
      const type = 'image/' + format
      const blob = await canvasBlob(canvas, type, format === 'jpeg' ? .95 : undefined)
      if (blob.type !== type) throw new Error('Unsupported export format')
      if (!alive.current) return
      const file = new File([blob], filename(format === 'jpeg' ? 'jpg' : 'png'), { type })
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current)
      const url = URL.createObjectURL(file)
      currentUrl.current = url
      setDownload({ url, file })
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      document.body.append(link)
      link.click()
      link.remove()
    } catch {
      if (alive.current) setError('The image could not be generated. Try downloading again or choose the other format.')
    } finally {
      if (alive.current) setBusy(false)
    }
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
        <button aria-pressed={format === 'png'} disabled={busy} onClick={() => setFormat('png')}>PNG</button>
        <button aria-pressed={format === 'jpeg'} disabled={busy} onClick={() => setFormat('jpeg')}>JPEG</button>
      </div></fieldset>
      <button className="button primary full" disabled={!complete || busy} onClick={() => void saveImage()}><Download size={19} /> {busy ? 'Generating image…' : 'Download image'}</button>
      {!complete && <p className="inline-note">Fill every photo slot before downloading.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {download && <div className="save-options">
        <p role="status">Your image is ready. On mobile, open the image and touch and hold it to save.</p>
        <a className="text-button" href={download.url} target="_blank" rel="noreferrer">Open image</a>
        {navigator.canShare?.({ files: [download.file] }) && <button className="text-button" onClick={async () => {
          try { await navigator.share({ files: [download.file] }) }
          catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Sharing failed. Open the image to save it instead.') }
        }}><Share2 size={16} /> Share image</button>}
      </div>}
      <div className="download-actions"><button className="button secondary" onClick={edit}><ArrowLeft size={17} /> Back to edit</button>
        <button className="button secondary" onClick={reset}><RotateCcw size={16} /> Start over</button></div>
    </aside>
  </div>
}
