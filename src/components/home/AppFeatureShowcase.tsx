import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Check, Monitor, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CourtLineGraphic } from './CourtLineGraphic';
import { FadeUp } from './Motion';
import './app-showcase.css';

const ease = [0.22, 1, 0.36, 1] as const;
const features = [
  {
    id: 'courts', label: 'Court booking', number: '01', category: 'FROM THE FIRST TAP TO THE FIRST RALLY',
    title: <>Find your court.<br /><em>Make your move.</em></>,
    description: 'See the arena, choose your floor and find the court time that fits your day. Your next game starts here.',
    facts: ['Visual floor selection', 'Court & time availability'],
    web: 'web-courts', phone: 'mobile-courts',
    webAlt: 'ZAWANA web court booking with available courts and one-hour time slots',
    phoneAlt: 'ZAWANA mobile floor selection with an illustration of the arena',
  },
  {
    id: 'private-course', label: 'Private course', number: '02', category: 'PERSONAL COACHING. YOUR NEXT LEVEL.',
    title: <>Your goals.<br /><em>Your coach.</em></>,
    description: 'Choose your coach and course, find a suitable session, then send your request. Follow the coach’s decision and your next steps in the app.',
    facts: ['Coach & course selection', 'Request, approval & booking status'],
    web: 'web-private-course', phone: 'mobile-private-course',
    webAlt: 'ZAWANA member private-course booking with demonstration coach and course selections',
    phoneAlt: 'ZAWANA member review screen for sending a private-course request to a coach',
  },
  {
    id: 'packages', label: 'Packages', number: '03', category: 'A LITTLE MORE ROOM TO PLAY',
    title: <>More play.<br /><em>Less planning.</em></>,
    description: 'Explore badminton packages on the web. Keep your active sessions and remaining visits close at hand on mobile.',
    facts: ['Package details & validity', 'Remaining session balances'],
    web: 'web-packages', phone: 'mobile-packages',
    webAlt: 'ZAWANA web package store showing demonstration Foundation, Social and Pathway packages',
    phoneAlt: 'ZAWANA mobile active membership cards with remaining session rings',
  },
  {
    id: 'attendance', label: 'Every visit', number: '04', category: 'THE LITTLE STEPS ADD UP',
    title: <>Show up.<br /><em>See it add up.</em></>,
    description: 'A simple calendar of your recorded visits. Look back at your attendance and keep your time at the club in perspective.',
    facts: ['Attendance calendar', 'Recorded check-in history'],
    web: 'web-attendance', phone: 'mobile-attendance',
    webAlt: 'ZAWANA web attendance calendar and a demonstration member’s recorded check-ins',
    phoneAlt: 'ZAWANA mobile attendance calendar showing marked training days',
  },

];

function BrowserBar() {
  return <div className="showcase-browser-bar" aria-hidden="true"><span><i /><i /><i /></span><span>THE ZAWANA</span><Monitor size={10} /></div>;
}

export function AppFeatureShowcase() {
  const [selected, setSelected] = useState(0);
  const reduced = useReducedMotion();
  const feature = features[selected];
  return <section id="app-features" className="app-feature-showcase" aria-labelledby="feature-showcase-title">
    <div className="public-container">
      <FadeUp className="feature-showcase-heading">
        <div><p className="app-kicker">THE SIGNATURE ZAWANA EXPERIENCE</p><h2 id="feature-showcase-title">Your next move.<br /><em>Made simple.</em></h2></div>
        <p>From your next rally to your weekly routine.<br />A closer look at the features that bring your club together.</p>
      </FadeUp>
      <div className="feature-selector" role="group" aria-label="Explore app features">
        {features.map((item, index) => <button type="button" key={item.id} aria-pressed={index === selected} aria-controls="feature-preview" onClick={() => setSelected(index)}><span>{item.number}</span>{item.label}{index === selected && <motion.i layoutId="feature-active-line" transition={{ duration: reduced ? 0 : 0.3, ease }} />}</button>)}
      </div>
      <div id="feature-preview" className="feature-preview">
        <div className="feature-preview-copy" aria-live="polite" aria-atomic="true">
          <span className="feature-edition">{feature.number} <span>/</span> THE EXPERIENCE</span>
          <h3>{feature.title}</h3><p>{feature.description}</p>
          <ul>{feature.facts.map(fact => <li key={fact}><Check size={13} strokeWidth={1.5} aria-hidden="true" />{fact}</li>)}</ul>
          <div className="feature-platform-key"><span><Monitor size={13} aria-hidden="true" /> WEB</span><span><Smartphone size={13} aria-hidden="true" /> MOBILE PREVIEW</span></div>
        </div>
        <div className="feature-screen-stage">
          <span className="feature-stage-watermark" aria-hidden="true">PLAY.</span>
          <CourtLineGraphic className="feature-court-graphic" />
          <AnimatePresence initial={false} mode="wait">
            <motion.figure className="feature-screen-composition" key={feature.id}
              initial={reduced ? false : { opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -12 }} transition={{ duration: reduced ? 0 : 0.4, ease }}>
              <div className="feature-web-screen"><BrowserBar /><img src={`/apps/${feature.web}.webp`} alt={feature.webAlt} width={1440} height={1000} loading="lazy" /></div>
              <div className="feature-phone-screen"><img src={`/apps/${feature.phone}.webp`} alt={feature.phoneAlt} width={390} height={844} loading="lazy" /></div>
              <figcaption>{feature.category}</figcaption>
            </motion.figure>
          </AnimatePresence>
        </div>
      </div>
      <p className="feature-preview-disclosure">Actual app screens with demonstration data. Preview designs and prices may differ at release. Features vary by platform and release.</p>
    </div>
  </section>;
}

const mobileScreens = [
  { src: 'mobile-times', alt: 'ZAWANA mobile morning, afternoon and evening booking time selection', label: 'FIND YOUR TIME', className: 'platform-phone--left' },
  { src: 'mobile-court-plan', alt: 'ZAWANA mobile visual court picker showing four badminton courts', label: 'PICK YOUR COURT', className: 'platform-phone--center' },
  { src: 'mobile-check-in', alt: 'ZAWANA mobile successful check-in screen with an active package balance', label: 'MAKE IT COUNT', className: 'platform-phone--right' },
];

export function AppPlatformShowcase({ mobile }: { mobile: boolean }) {
  const reduced = useReducedMotion();
  return <section className={`app-platform-showcase ${mobile ? 'app-platform-showcase--web' : ''}`} aria-labelledby="platform-showcase-title">
    <div className="public-container platform-showcase-grid">
      <FadeUp className="platform-showcase-copy">
        <p className="app-kicker">ONE CLUB. TWO WAYS IN.</p>
        <h2 id="platform-showcase-title">{mobile ? <>The bigger<br /><em>picture.</em></> : <>Your club,<br /><em>in your pocket.</em></>}</h2>
        <p>{mobile ? 'A little more space for your schedule. Explore the web member experience, from court times to your next package.' : 'From finding your court to making every visit count. Preview a club experience designed to go with you.'}</p>
        <Link to={mobile ? '/apps/web' : '/apps/mobile'} className="platform-showcase-link">{mobile ? 'Explore the web app' : 'Discover the mobile app'} <ArrowUpRight size={19} aria-hidden="true" /></Link>
        <span className="platform-release-note">{mobile ? 'Website under testing · Online submissions not processed' : 'iOS & Android preview · Release coming soon'}</span>
      </FadeUp>
      <div className={`platform-showcase-visual ${mobile ? 'platform-showcase-visual--web' : ''}`}>
        <CourtLineGraphic className="platform-court-graphic" />
        {mobile ? <motion.div className="platform-web-frame" initial={reduced ? false : { opacity: 0, y: 32, rotate: -4 }} whileInView={{ opacity: 1, y: 0, rotate: -2 }} viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.8, ease }}><BrowserBar /><img src="/apps/web-dashboard.webp" alt="The actual ZAWANA web member dashboard with a demonstration schedule and package balance" width={1440} height={1000} loading="lazy" /></motion.div>
          : <div className="platform-phone-trio">{mobileScreens.map((screen, index) => <motion.figure key={screen.src} className={`platform-phone ${screen.className}`} initial={reduced ? false : { opacity: 0, y: 45 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.85, delay: reduced ? 0 : index * 0.12, ease }}><div><img src={`/apps/${screen.src}.webp`} alt={screen.alt} width={390} height={screen.src === 'mobile-check-in' ? 867 : 844} loading="lazy" /></div><figcaption>{screen.label}</figcaption></motion.figure>)}</div>}
        <span className="platform-visual-caption">YOUR COURT. YOUR PACE. YOUR ZAWANA.</span>
      </div>
    </div>
    <div className="platform-section-bottom public-container"><span>DESIGNED FOR YOUR CLUB DAY</span><span>THE ART OF PERFORMANCE <ArrowRight size={13} aria-hidden="true" /></span></div>
  </section>;
}
