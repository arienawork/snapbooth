import { ArrowDown, ArrowRight, Camera, Download, Heart, LayoutGrid, ShieldCheck, Sparkles } from 'lucide-react'

const samples = Array.from({ length: 4 }, (_, index) => '/media/snap-' + (index + 1) + '.webp')
const steps = [
  { icon: LayoutGrid, title: 'Open the booth', text: 'Start with a classic four-photo strip.', color: 'pink' },
  { icon: Camera, title: 'Strike a pose', text: 'Take a few snaps or upload your favourites.', color: 'lavender' },
  { icon: Sparkles, title: 'Make it yours', text: 'Play with filters, frames and stickers.', color: 'peach' },
  { icon: Download, title: 'Save your snaps', text: 'Download your creation in high quality.', color: 'mint' },
]

export function Brand() {
  return <><span className="brand-mark"><Camera size={19} strokeWidth={2.1} /></span><span>Snap<span className="brand-pink">Booth</span></span></>
}

export function Home({ start }: { start: () => void }) {
  return <>
    <section className="hero content">
      <div className="hero-copy">
        <span className="eyebrow"><Sparkles size={14} /> YOUR ONLINE PHOTOBOOTH</span>
        <h1>Make memories,<br /><span>one snap</span> at a time<span className="punctuation">.</span></h1>
        <p>Take four photos, add your personal touch, and save your classic photo strip.</p>
        <button className="button primary hero-cta" onClick={start}><Camera size={19} /> Start Photobooth <ArrowRight size={19} /></button>
        <div className="hero-privacy"><ShieldCheck size={15} /> Your photos stay on your device.</div>
      </div>
      <div className="hero-art" role="img" aria-label="Two classic four-photo strips, one pink and one black and white">
        <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
        <span className="art-spark star-one">✧</span><span className="art-spark star-two">✦</span><span className="art-spark star-three">✧</span>
        <Heart className="art-heart" size={42} strokeWidth={1.35} />
        <div className="art-tape tape-top" />
        <div className="hero-strip hero-strip-back">
          {[...samples].reverse().map(src => <img key={src} src={src} alt="" />)}
          <span>the good stuff ♡</span>
        </div>
        <div className="hero-strip">
          {samples.map(src => <img key={src} src={src} alt="" />)}
          <span>little moments <Heart size={10} fill="currentColor" /></span>
        </div>
        <div className="art-tape tape-front" />
        <span className="art-spark star-four">✦</span>
      </div>
    </section>
    <section className="how-wrap" id="how-it-works">
      <div className="content how">
        <div className="how-heading"><h2>How it works</h2><ArrowDown size={21} aria-hidden="true" /></div>
        <div className="step-grid">
          {steps.map(({ icon: Icon, title, text, color }) => <article key={title} className="step-card">
            <span className={'step-icon ' + color}><Icon size={20} strokeWidth={1.9} /></span>
            <h3>{title}</h3><p>{text}</p>
          </article>)}
        </div>
      </div>
    </section>
  </>
}

