import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowRight, Camera, CameraOff, FlipHorizontal2, Image, ImagePlus, Timer, Upload, Volume2, VolumeX, X } from 'lucide-react'
import { createPhoto, type Filter, type Photo, type Project, type Template } from './model'
import { captureFrame, importImage, releaseImage } from './renderer'

export function FilterOptions({ value, update }: { value?: Filter; update: (filter: Filter) => void }) {
  return <div className="segments" role="group" aria-label="Photo filter">
    <button aria-pressed={value === 'normal'} onClick={() => update('normal')}>Normal</button>
    <button aria-pressed={value === 'black-and-white'} onClick={() => update('black-and-white')}>Black &amp; White</button>
  </div>
}

const wait = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

function shutter(audio: AudioContext | null) {
  if (!audio || audio.state !== 'running') return
  const oscillator = audio.createOscillator()
  const volume = audio.createGain()
  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(400, audio.currentTime)
  oscillator.frequency.exponentialRampToValueAtTime(110, audio.currentTime + .08)
  volume.gain.setValueAtTime(.15, audio.currentTime)
  volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .09)
  oscillator.connect(volume).connect(audio.destination)
  oscillator.start()
  oscillator.stop(audio.currentTime + .1)
}

const hostedCameraUrl = import.meta.env.VITE_DEVICE_BROWSER_URL as string | undefined

function cameraError(error: unknown) {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access was denied. Allow Camera in your browser’s site settings, then retry.'
  if (name === 'NotFoundError') return 'This browser couldn’t find a camera. Connect or enable a camera, then retry.'
  if (name === 'OverconstrainedError') return 'The requested camera is unavailable. Try the default camera.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The browser couldn’t read from the camera. Close other apps or tabs using it, then retry.'
  return 'The camera couldn’t start. Check your browser’s camera settings and retry.'
}

function cameraRestriction() {
  if (!window.isSecureContext) return 'Camera access requires an HTTPS page or localhost.'
  const policy = (document as Document & {
    permissionsPolicy?: { allowsFeature: (feature: string) => boolean }
    featurePolicy?: { allowsFeature: (feature: string) => boolean }
  })
  if ((policy.permissionsPolicy ?? policy.featurePolicy)?.allowsFeature('camera') === false) {
    return 'This preview blocks camera access. Open SnapBooth directly in your browser.'
  }
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser doesn’t provide camera access. Open SnapBooth in Chrome, Firefox, Edge or Safari.'
  return ''
}

export function Capture({ template, project, filter, setFilter, initialSlot, initialMode, setPhoto, edit }: {
  template: Template; project: Project; filter: Filter; setFilter: (filter: Filter) => void
  initialSlot: number | null; initialMode: 'camera' | 'upload' | null
  setPhoto: (index: number, photo: Photo) => void; edit: () => void
}) {
  const [mode, setMode] = useState(initialMode === 'upload' ? 'upload' : null)
  const [cameraId, setCameraId] = useState('')
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [mirrored, setMirrored] = useState(true)
  const [seconds, setSeconds] = useState(3)
  const [sound, setSound] = useState(false)
  const [ready, setReady] = useState(false)
  const [opening, setOpening] = useState(false)
  const [playBlocked, setPlayBlocked] = useState(false)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [flash, setFlash] = useState(false)
  const [target, setTarget] = useState(initialSlot)
  const [taking, setTaking] = useState<number | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const cameraRequest = useRef(0)
  const frameTimeout = useRef(0)
  const audio = useRef<AudioContext | null>(null)
  const sequence = useRef(0)
  const alive = useRef(true)
  const filled = project.photos.filter(Boolean).length
  const empty = project.photos.flatMap((photo, index) => photo ? [] : [index])
  const all = template.slots.map((_, index) => index)
  const slotRatio = template.slots[0].width * template.width / (template.slots[0].height * template.height)
  const isEmbedded = window.self !== window.top
  const directCameraUrl = hostedCameraUrl && new URL(hostedCameraUrl).origin !== window.location.origin
    ? hostedCameraUrl : isEmbedded ? window.location.href : undefined

  function closeCamera() {
    cameraRequest.current++
    window.clearTimeout(frameTimeout.current)
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
  }

  async function listCameras(request: number) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      if (alive.current && request === cameraRequest.current) {
        setCameras(devices.filter(device => device.kind === 'videoinput' && device.deviceId))
      }
    } catch {
      // Some browsers only expose a default camera.
    }
  }

  useEffect(() => {
    alive.current = true
    const mediaDevices = navigator.mediaDevices
    const devicesChanged = () => {
      if (stream.current?.active) void listCameras(cameraRequest.current)
    }
    mediaDevices?.addEventListener('devicechange', devicesChanged)
    return () => {
      alive.current = false
      mediaDevices?.removeEventListener('devicechange', devicesChanged)
      sequence.current++
      closeCamera()
      void audio.current?.close().catch(() => {})
    }
  }, [])

  function failCamera(message: string) {
    closeCamera()
    cancel()
    setReady(false)
    setOpening(false)
    setPlayBlocked(false)
    setError(message)
  }

  function cameraHasFrame() {
    const element = video.current
    if (!element || !stream.current?.active || element.srcObject !== stream.current
      || element.paused || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !element.videoWidth) return
    window.clearTimeout(frameTimeout.current)
    setReady(true)
    setOpening(false)
    setPlayBlocked(false)
    setError('')
  }

  async function playCamera() {
    const element = video.current
    if (!element || !stream.current) return
    const request = cameraRequest.current
    window.clearTimeout(frameTimeout.current)
    frameTimeout.current = window.setTimeout(() => {
      if (request === cameraRequest.current) failCamera('The camera connected but didn’t send a video frame. Close other apps using it, then retry.')
    }, 10_000)
    try {
      await element.play()
      if (request === cameraRequest.current) cameraHasFrame()
    } catch (cause) {
      if (request !== cameraRequest.current) return
      if (cause instanceof Error && (cause.name === 'NotAllowedError' || cause.name === 'AbortError')) {
        window.clearTimeout(frameTimeout.current)
        setOpening(false)
        setPlayBlocked(true)
      } else {
        failCamera('The live preview couldn’t play. Retry the camera or upload photos.')
      }
    }
  }

  async function openCamera(deviceId = '') {
    cancel()
    closeCamera()
    setMode('camera')
    setCameraId(deviceId)
    setReady(false)
    setPlayBlocked(false)
    const restriction = cameraRestriction()
    if (restriction) {
      setOpening(false)
      setError(restriction)
      return
    }
    setError('')
    setOpening(true)
    const request = cameraRequest.current
    const current = () => alive.current && request === cameraRequest.current
    try {
      // The first call asks for permission and unlocks the browser’s camera list.
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1440 } }
          : { facingMode: { ideal: 'user' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      })
      const element = video.current
      if (!current() || !element) {
        media.getTracks().forEach(track => track.stop())
        return
      }
      const track = media.getVideoTracks()[0]
      if (!track || track.readyState !== 'live') {
        media.getTracks().forEach(item => item.stop())
        failCamera('The selected camera is unavailable. Retry the camera or upload photos.')
        return
      }
      stream.current = media
      const settings = track.getSettings()
      setCameraId(settings.deviceId ?? deviceId)
      setMirrored(settings.facingMode !== 'environment')
      track.onended = () => {
        if (current()) failCamera('The camera disconnected. Reconnect it and retry.')
      }
      element.muted = true
      element.srcObject = media
      void playCamera()
      void listCameras(request)
    } catch (cause) {
      if (current()) failCamera(deviceId && cause instanceof Error && ['NotFoundError', 'OverconstrainedError'].includes(cause.name)
        ? 'That camera is unavailable. Choose another camera or retry the default.' : cameraError(cause))
    }
  }

  function useUploads() {
    cancel()
    closeCamera()
    setMode('upload')
    setReady(false)
    setOpening(false)
    setPlayBlocked(false)
    setError('')
  }

  function cancel() {
    sequence.current++
    setRunning(false)
    setCount(null)
    setFlash(false)
    setTaking(null)
  }

  async function shoot(indices: number[]) {
    if (!ready || running || !indices.length) return
    const id = ++sequence.current
    const current = () => sequence.current === id
    setError('')
    setRunning(true)
    if (sound) {
      try {
        audio.current ??= new AudioContext()
        void audio.current.resume().catch(() => {})
      } catch { /* The camera can capture silently if audio is unavailable. */ }
    }
    try {
      for (const index of indices) {
        setTaking(index)
        for (let second = seconds; second > 0; second--) {
          if (!current()) return
          setCount(second)
          await wait(1000)
        }
        if (!current()) return
        const element = video.current
        if (!element?.videoWidth || !stream.current?.active) throw new Error('The camera is unavailable.')
        setCount(null)
        setFlash(true)
        shutter(sound ? audio.current : null)
        const blob = await captureFrame(element)
        if (!current()) return
        setPhoto(index, createPhoto(URL.createObjectURL(blob), filter, mirrored))
        await wait(150)
        if (!current()) return
        setFlash(false)
        await wait(250)
        if (!current()) return
      }
      setTarget(null)
    } catch {
      if (current()) setError('The photo could not be captured. Check the camera preview and try again.')
    } finally {
      if (current()) cancel()
    }
  }

  async function upload(files: File[], slot: number | null) {
    if (uploading || !files.length) return
    const available = slot === null ? empty : [slot]
    if (!available.length) {
      setError('All slots are filled. Select a photo to replace it.')
      return
    }
    setUploading(true)
    setError('')
    const messages: string[] = []
    let next = 0
    try {
      for (const file of files) {
        if (next >= available.length) {
          messages.push('The remaining files were skipped because the selected slots are full.')
          break
        }
        try {
          const source = await importImage(file)
          if (!alive.current) {
            releaseImage(source)
            return
          }
          setPhoto(available[next++], createPhoto(source, filter))
        } catch (cause) {
          messages.push(cause instanceof Error ? cause.message : 'An image could not be opened. Try another file.')
        }
      }
      if (alive.current) {
        setError(messages.join(' '))
        if (next) setTarget(null)
      }
    } finally {
      if (alive.current) setUploading(false)
    }
  }

  function inputChanged(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    void upload(files, target)
  }

  return <div className="capture-grid">
    <div className="panel capture-panel">
      <div className="mode-tabs" role="group" aria-label="Photo source">
        <button aria-pressed={mode === 'camera'} disabled={uploading || running || opening} onClick={() => {
          if (mode !== 'camera') void openCamera()
        }}><Camera size={18} /> Camera</button>
        <button aria-pressed={mode === 'upload'} disabled={uploading || running} onClick={useUploads}><Upload size={18} /> Upload photos</button>
      </div>
      <div className="video-stage" hidden={mode !== 'camera'} style={{ aspectRatio: slotRatio, width: 'min(100%, ' + slotRatio * 570 + 'px)' }}>
          <video ref={video} muted playsInline onLoadedData={cameraHasFrame} onPlaying={cameraHasFrame} aria-label="Live camera preview" style={{
            transform: mirrored ? 'scaleX(-1)' : undefined,
            filter: filter === 'black-and-white' ? 'grayscale(1)' : undefined,
          }} />
          {!ready && <div className="stage-message"><CameraOff size={27} />
            <strong>{playBlocked ? 'Start the live preview' : opening ? 'Connecting to your camera…' : 'Camera unavailable'}</strong>
            {playBlocked && <button className="button secondary" onClick={() => void playCamera()}>Play camera preview</button>}
            {!opening && !playBlocked && <button className="button secondary" onClick={() => void openCamera()}>Retry camera</button>}
          </div>}
          {ready && <span className="live-badge"><i /> Live camera</span>}
          {taking !== null && <span className="capture-badge" aria-live="polite">Photo {taking + 1} of {all.length}</span>}
          {count !== null && <div className="countdown" role="status" aria-label={count + ' seconds until photo'}>{count}</div>}
          {flash && <div className="shutter" />}
        </div>
      {mode === 'camera' ? <>
        {(ready || cameras.length > 0) && <label className="field camera-picker">Camera device
          <select value={cameras.some(camera => camera.deviceId === cameraId) ? cameraId : ''} disabled={opening || running}
            onChange={event => void openCamera(event.target.value)}>
            <option value="">Default camera</option>
            {cameras.map((camera, index) => <option key={camera.deviceId} value={camera.deviceId}>{camera.label || 'Camera ' + (index + 1)}</option>)}
          </select>
        </label>}
        <div className="camera-toolbar">
          <label className="timer-field"><Timer size={17} /><select aria-label="Countdown length" value={seconds} disabled={running} onChange={event => setSeconds(Number(event.target.value))}>
            {[3, 5, 10].map(value => <option key={value} value={value}>{value} sec</option>)}
          </select></label>
          <button title="Mirror camera" className="icon-button" aria-label="Mirror camera" aria-pressed={mirrored} disabled={running} onClick={() => setMirrored(!mirrored)}><FlipHorizontal2 size={18} /></button>
          <button title="Shutter sound" className="icon-button" aria-label="Shutter sound" aria-pressed={sound} disabled={running} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
          {running
            ? <button className="button secondary shutter-button" onClick={cancel}><X size={18} /> Cancel</button>
            : <button className="button primary shutter-button" disabled={!ready} onClick={() => void shoot(target === null ? (empty.length ? empty : all) : [target])}><Camera size={18} />
              {target !== null ? (project.photos[target] ? 'Retake photo ' : 'Take photo ') + (target + 1) : filled === 0 ? 'Start capture' : empty.length ? 'Capture remaining' : 'Retake all'}
            </button>}
        </div>
      </> : mode === 'upload' ? <div
        className="drop-zone" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          void upload(Array.from(event.dataTransfer.files), target)
        }}>
        <span className="stage-icon"><ImagePlus size={25} /></span>
        <h2>{target === null ? 'Upload your photos' : 'Upload photo ' + (target + 1)}</h2>
        <p>{target === null ? 'Drag photos here or choose them from your device.' : 'Choose an image for the selected slot.'}</p>
        <button className="button primary" disabled={uploading} onClick={() => fileInput.current?.click()}><Upload size={17} /> {uploading ? 'Opening photos…' : target === null ? 'Choose photos' : 'Choose photo'}</button>
        <small>JPEG, PNG or WebP · up to 20 MB each</small>
      </div> : <div className="drop-zone capture-welcome">
        <span className="stage-icon"><Camera size={26} /></span>
        <h2>{initialMode === 'camera' && target !== null ? 'Retake photo ' + (target + 1) : 'Ready for your close-up?'}</h2>
        <p>Allow camera access to choose a camera and take a photo, or upload photos from your device.</p>
        <button className="button primary" onClick={() => void openCamera()}><Camera size={17} /> Enable camera</button>
        <small>SnapBooth uses your camera only while this screen is open.</small>
        {directCameraUrl && <a className="text-button" href={directCameraUrl} target="_blank" rel="noopener noreferrer">Use the camera on your device</a>}
      </div>}
      <input hidden ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple={target === null} onChange={inputChanged} />
      {error && <div className="error" role="alert">
        <p>{error}</p>
        {mode === 'camera' && <div className="camera-recovery">
          {directCameraUrl && <a className="text-button" href={directCameraUrl} target="_blank" rel="noopener noreferrer">Use the camera on your device</a>}
          <button className="text-button" onClick={useUploads}>Switch to upload</button>
        </div>}
      </div>}
      <fieldset className="filter-row" disabled={running || uploading}><legend>Photo filter</legend><FilterOptions value={filter} update={setFilter} /></fieldset>
    </div>
    <aside className="panel capture-review">
      <div className="panel-heading"><h2>Your photos</h2><span className="photo-pill" aria-live="polite">{filled} / {all.length}</span></div>
      <p>{template.name} · {all.length} {all.length === 1 ? 'photo' : 'photos'}</p>
      <div className="review-photos">
        {project.photos.map((photo, index) => <button key={index} aria-label={(photo ? 'Replace photo ' : 'Select photo ') + (index + 1)} aria-pressed={target === index} disabled={running || uploading} onClick={() => setTarget(target === index ? null : index)}>
          {photo ? <img src={photo.source} alt="" style={{ transform: photo.mirrored ? 'scaleX(-1)' : undefined, filter: photo.filter === 'black-and-white' ? 'grayscale(1)' : undefined }} /> : <Image size={20} />}
          <span>{index + 1}</span>
        </button>)}
      </div>
      {target !== null && <button className="text-button" onClick={() => setTarget(null)} disabled={running || uploading}>Clear photo selection</button>}
      <p>{empty.length ? 'Fill every slot to continue. Select a slot to add or replace one photo.' : 'All slots are ready. Select a photo to replace or retake it.'}</p>
      <button className="button primary full" disabled={!!empty.length || running || uploading} onClick={edit}>Continue to edit <ArrowRight size={18} /></button>
    </aside>
  </div>
}
