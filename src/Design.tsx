import { useRef } from 'react'
import { Camera, Download, FileImage, Images, LayoutGrid, LockKeyhole, Maximize2, Sparkles, X } from 'lucide-react'

const samples = [
  { src: '/media/sample-graduation.png', alt: 'Graduation photo strip with a blue star frame and A little memory caption', width: 600, height: 1800 },
  { src: '/media/sample-media-team.png', alt: 'Media Team photo strip with a green star frame', width: 426, height: 1280 },
]
const steps = [
  { icon: LayoutGrid, title: 'Open the booth', text: 'Start with a classic four-photo strip.' },
  { icon: Camera, title: 'Strike a pose', text: 'Take four snaps or upload your favourites.' },
  { icon: Sparkles, title: 'Make it yours', text: 'Choose a filter, decorate the frame, and add stickers.' },
  { icon: Download, title: 'Save your snaps', text: 'Download your finished strip as a PNG or JPEG.' },
]

export function Brand() {
  return <><span className="brand-mark"><Camera size={17} /></span><span>SnapBooth</span></>
}

function TrafficLights() {
  return <span className="traffic-lights" aria-hidden="true"><i /><i /><i /></span>
}

export function Home({ start, upload }: { start: () => void; upload: () => void }) {
  const preview = useRef<HTMLDialogElement>(null)
  return <>
    <section className="desktop" aria-labelledby="booth-title">
      <div className="desktop-scene">
        <a className="desktop-folder guide-folder" href="#how-it-works"><i aria-hidden="true" />Booth guide</a>
        <button className="desktop-folder photos-folder" onClick={upload}><i aria-hidden="true" />Upload photos</button>
        <div className="studio-window">
          <div className="titlebar"><TrafficLights /><span><Camera size={14} /> SnapBooth Studio</span></div>
          <div className="studio-copy">
            <h1 id="booth-title">Make memories,<br /><em>one snap</em><br />at a time.</h1>
            <p>Four photos, your favourite stickers, and a little memory to keep.</p>
            <div className="studio-actions">
              <button className="button primary" onClick={start}><Camera size={17} />Start Photobooth</button>
              <button className="button secondary" onClick={upload}><Images size={17} />Upload photos</button>
            </div>
          </div>
          <div className="window-status"><span><LockKeyhole size={13} /> Photos stay on your device</span><span>600 × 1800 px</span></div>
        </div>
        <figure className="sample-window">
          <figcaption><FileImage size={14} />Sample strips<button onClick={() => preview.current?.showModal()} aria-label="Enlarge sample strips"><Maximize2 size={14} /></button></figcaption>
          <div className="sample-board">{samples.map(sample => <img key={sample.src} {...sample} fetchPriority="high" />)}</div>
        </figure>
      </div>
      <dialog className="sample-dialog" ref={preview} aria-label="Full sample strips">
        <div className="titlebar"><span>Sample strips</span><form method="dialog"><button aria-label="Close sample strips"><X size={17} /></button></form></div>
        <div className="sample-dialog-images">{samples.map(sample => <img key={sample.src} {...sample} />)}</div>
      </dialog>
    </section>
    <section className="how-wrap" id="how-it-works">
      <div className="content how">
        <div className="how-heading"><h2>How it works</h2></div>
        <div className="step-grid">
          {steps.map(({ icon: Icon, title, text }) => <article key={title} className="step-card">
            <span className="step-icon"><Icon size={20} strokeWidth={1.7} /></span>
            <h3>{title}</h3><p>{text}</p>
          </article>)}
        </div>
      </div>
    </section>
  </>
}
