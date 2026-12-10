import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, Check, Heart, ShieldCheck, X } from 'lucide-react'
import './style.css'
import { Brand, Home } from './Design'
import { Capture } from './Capture'
import { Editor, type Commit } from './Editor'
import { Preview } from './Preview'
import { classicStrip, newProject, type Filter, type Photo, type Project } from './model'
import { releaseImage } from './renderer'

type Screen = 'home' | 'capture' | 'edit' | 'download'
type Timeline = { past: Project[]; project: Project; future: Project[]; group?: string; time?: number }
const steps = ['capture', 'edit', 'download'] as const
const info: Record<typeof steps[number], [string, string]> = {
  capture: ['Strike a pose', 'Take or upload four photos for your Classic Strip.'],
  edit: ['Make it yours', 'Give your photos a personal touch with filters, frames and little extras.'],
  download: ['Save your snaps', 'Your photobooth creation is ready to keep.'],
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [filter, setFilter] = useState<Filter>('normal')
  const [capture, setCapture] = useState<{ slot: number | null; mode: 'camera' | 'upload' | null; fromEditor: boolean }>({ slot: null, mode: null, fromEditor: false })
  const [timeline, setTimeline] = useState<Timeline>(() => ({ project: newProject(), past: [], future: [] }))
  const main = useRef<HTMLElement>(null)
  const privacy = useRef<HTMLDialogElement>(null)
  const sources = useRef(new Set<string>())
  const hasNavigated = useRef(false)
  const project = timeline.project
  const template = classicStrip
  const dirty = project.photos.some(Boolean) || project.layers.length > 0
  const screenIndex = screen === 'home' ? -1 : steps.indexOf(screen)

  useEffect(() => {
    if (!hasNavigated.current) {
      hasNavigated.current = true
      return
    }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [screen])

  useEffect(() => {
    const used = new Set([timeline.project, ...timeline.past, ...timeline.future].flatMap(state => state.photos.flatMap(photo => photo ? [photo.source] : [])))
    for (const source of sources.current) {
      if (!used.has(source)) {
        releaseImage(source)
        sources.current.delete(source)
      }
    }
  }, [timeline])

  useEffect(() => {
    const stored = sources.current
    return () => stored.forEach(releaseImage)
  }, [])

  const commit: Commit = (modify, group) => {
    const time = Date.now()
    setTimeline(previous => ({
      past: group && group === previous.group && time - (previous.time ?? 0) < 850
        ? previous.past : [...previous.past.slice(-39), previous.project],
      project: modify(previous.project), future: [], group, time,
    }))
  }

  function undo() {
    setTimeline(previous => {
      const last = previous.past.at(-1)
      if (!last) return previous
      return { past: previous.past.slice(0, -1), project: last, future: [previous.project, ...previous.future] }
    })
  }

  function redo() {
    setTimeline(previous => {
      const [first, ...future] = previous.future
      if (!first) return previous
      return { past: [...previous.past, previous.project], project: first, future }
    })
  }

  function start(mode: 'upload' | null = null) {
    setCapture({ slot: null, mode, fromEditor: false })
    setScreen('capture')
  }

  function setPhoto(index: number, photo: Photo) {
    sources.current.add(photo.source)
    if (capture.fromEditor) {
      commit(previous => ({ ...previous, photos: previous.photos.map((item, i) => i === index ? photo : item) }))
    } else {
      setTimeline(previous => ({ ...previous, project: { ...previous.project, photos: previous.project.photos.map((item, i) => i === index ? photo : item) }, group: undefined, future: [] }))
    }
  }

  function edit() {
    if (!capture.fromEditor) setTimeline(current => ({ project: current.project, past: [], future: [] }))
    setScreen('edit')
  }

  function reset() {
    if (dirty && !window.confirm('Start over and clear your current photos and edits?')) return
    setTimeline({ project: newProject(), past: [], future: [] })
    setFilter('normal')
    setScreen('home')
  }

  function back() {
    if (screen === 'capture') setScreen(capture.fromEditor ? 'edit' : 'home')
    if (screen === 'edit') {
      setCapture({ slot: null, mode: null, fromEditor: true })
      setScreen('capture')
    }
    if (screen === 'download') setScreen('edit')
  }

  let body: ReactNode
  if (screen === 'home') body = <Home start={() => start()} upload={() => start('upload')} />
  if (screen === 'capture') body = <Capture template={template} project={project} filter={filter} setFilter={setFilter} initialSlot={capture.slot}
    initialMode={capture.mode} setPhoto={setPhoto} edit={edit} />
  if (screen === 'edit') body = <Editor template={template} project={project} commit={commit} undo={undo} redo={redo} canUndo={!!timeline.past.length}
    canRedo={!!timeline.future.length} preview={() => setScreen('download')} capture={(slot, mode) => {
      if (slot !== null && project.photos[slot]) setFilter(project.photos[slot]!.filter)
      setCapture({ slot, mode, fromEditor: true })
      setScreen('capture')
    }} />
  if (screen === 'download') body = <Preview project={project} template={template} edit={() => setScreen('edit')} reset={reset} />

  return <>
    <header className="header">
      <div className="content header-inner">
        <button className="brand" onClick={() => setScreen('home')} aria-label="SnapBooth home"><Brand /></button>
        <nav aria-label="Main navigation">
          <a className="nav-link" href="#how-it-works" onClick={event => {
            event.preventDefault()
            setScreen('home')
            if (screen === 'home') document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'instant' })
            else requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'instant' })))
          }}>How it works</a>
          {screen === 'home' && <button className="button header-cta" onClick={() => start()}>Open booth <ArrowRight size={16} /></button>}
        </nav>
      </div>
    </header>
    <main className={screen === 'home' ? 'landing' : 'workspace'} ref={main} tabIndex={-1}>
      {screen === 'home' ? body : <div className="content wizard">
        <div className="wizard-top">
          <button className="text-button go-back" onClick={back}><ArrowLeft size={17} /> Back</button>
          <ol className="progress" aria-label="Photobooth progress">
            {steps.map((step, index) => <li key={step} aria-current={step === screen ? 'step' : undefined} className={index < screenIndex ? 'completed' : ''}>
              <span>{index < screenIndex ? <Check size={13} /> : index + 1}</span><span>{step[0].toUpperCase() + step.slice(1)}</span>
            </li>)}
          </ol>
        </div>
        <div className="screen-heading"><h1>{info[screen][0]}<span>.</span></h1><p>{info[screen][1]}</p></div>
        {body}
      </div>}
    </main>
    <footer className="footer">
      <div className="content footer-inner">
        <span className="footer-brand">Snap<span>Booth</span> <Heart size={13} /></span>
        <button className="text-button" onClick={() => privacy.current?.showModal()}><ShieldCheck size={15} /> Privacy</button>
      </div>
    </footer>
    <dialog className="privacy-dialog" ref={privacy} aria-labelledby="privacy-title">
      <form method="dialog"><button className="icon-button privacy-close" aria-label="Close privacy"><X size={20} /></button></form>
      <div className="stage-icon"><ShieldCheck size={23} /></div><h2 id="privacy-title">Your photos stay with you</h2>
      <p>SnapBooth processes photos and edits in your browser. Camera access is requested only when you choose to use it, and the stream stops when you leave capture or switch to uploads. Your photos are cleared when you refresh, close the tab, or start over.</p>
      <form method="dialog"><button className="button primary">Got it</button></form>
    </dialog>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
