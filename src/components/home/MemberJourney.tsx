import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Bell, CalendarDays, Check, CheckCheck, CreditCard, Globe2, Layers3, Pause, Play, RotateCcw, UserRound, Users } from 'lucide-react';
import { FadeUp } from './Motion';

const ease = [0.22, 1, 0.36, 1] as const;
const steps = [
  { title: 'Choose & request', direction: 'YOU → COACH', heading: 'Your goals. Your request.', description: 'Pick your coach, course, date and available court time. Review the details and send your private-course request.', status: 'Request sent · Awaiting coach', icon: UserRound },
  { title: 'Your coach responds', direction: 'COACH → YOU', heading: 'A clear answer. In your app.', description: 'Your coach reviews the request. Check the decision in your bookings and notifications; a request is subject to coach availability.', status: 'Coach decision · Check your next steps', icon: Bell },
  { title: 'Confirm your session', direction: 'YOUR NEXT STEP', heading: 'Know where you stand.', description: 'After approval, follow the payment instructions and deadline shown in the app. Check that your session is confirmed before heading to the arena.', status: 'Follow payment steps → Check confirmation', icon: CheckCheck },
];

const benefits = [
  { icon: CalendarDays, label: 'YOUR SCHEDULE', title: 'Everything, in one view.', text: 'Upcoming courts, private courses and booking status in your member space.' },
  { icon: Bell, label: 'YOUR UPDATES', title: 'Know the next step.', text: 'Booking decisions and service updates in your inbox. Optional device alerts where supported.' },
  { icon: Users, label: 'YOUR PEOPLE', title: 'Make room for others.', text: 'Purchase badminton packages for yourself or a named dependent.' },
  { icon: CreditCard, label: 'YOUR RECORDS', title: 'Keep the details close.', text: 'View recorded payments and receipts alongside your club activity.' },
  { icon: Globe2, label: 'YOUR LANGUAGE', title: 'Feel at home.', text: 'Use the app in English or Myanmar and save your language preference.' },
  { icon: Layers3, label: 'YOUR ROUTINE', title: 'Less to keep track of.', text: 'See remaining sessions, package validity and recorded check-ins without a separate spreadsheet.' },
];

export function MemberJourney() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  const step = steps[selected];
  const StepIcon = step.icon;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (selected === steps.length - 1) setPlaying(false);
      else setSelected(value => value + 1);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [playing, selected]);

  return <>
    <section className="member-journey" aria-labelledby="member-journey-title">
      <div className="public-container">
        <FadeUp className="member-journey-heading">
          <div><p className="app-kicker">PRIVATE COACHING. A CLEARER CONNECTION.</p><h2 id="member-journey-title">Your game.<br /><span>Your next level.</span></h2></div>
          <div><p>From your request to your coach’s response.<br />Every step, easy to follow.</p><button type="button" className="journey-play" onClick={() => { if (playing) setPlaying(false); else { setSelected(0); setPlaying(true); } }}>{playing ? <Pause size={14} aria-hidden="true" /> : selected === 2 ? <RotateCcw size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{playing ? 'Pause walkthrough' : selected === 2 ? 'Replay walkthrough' : 'Play walkthrough'}</button></div>
        </FadeUp>
        <div className="journey-layout">
          <div className="journey-diagram" role="img" aria-label="Private-course flow: you send a booking request to your coach; your coach sends a decision back to you. After approval, you follow payment and confirmation steps in the app.">
            <div className={`journey-person journey-person--member ${selected !== 1 ? 'is-current' : ''}`}><span className="journey-avatar"><UserRound size={32} strokeWidth={1.3} /></span><strong>You</strong><span>YOUR GOALS. YOUR GAME.</span></div>
            <motion.svg viewBox="0 0 600 300" fill="none" aria-hidden="true" initial="hidden" whileInView="visible" viewport={{ once: true, amount: .3 }}>
              <path d="M160 105C260 25 340 25 440 105" stroke="currentColor" opacity=".16" />
              <path d="M440 195C340 275 260 275 160 195" stroke="currentColor" opacity=".16" />
              <motion.path key={`request-${selected}`} d="M160 105C260 25 340 25 440 105" stroke="currentColor" strokeWidth="2" initial={reduced ? false : { pathLength: 0 }} variants={{ visible: { pathLength: 1 } }} transition={{ duration: reduced ? 0 : 1.1, ease }} opacity={selected === 0 ? 1 : .2} />
              <motion.path key={`reply-${selected}`} d="M440 195C340 275 260 275 160 195" stroke="currentColor" strokeWidth="2" initial={reduced ? false : { pathLength: 0 }} variants={{ visible: { pathLength: 1 } }} transition={{ duration: reduced ? 0 : 1.1, ease }} opacity={selected === 1 ? 1 : .2} />
              <path d="M427 88L440 105L419 102" stroke="currentColor" strokeWidth="2" opacity={selected === 0 ? 1 : .2} />
              <path d="M173 212L160 195L181 198" stroke="currentColor" strokeWidth="2" opacity={selected === 1 ? 1 : .2} />
            </motion.svg>
            <span className={`journey-arrow-label journey-arrow-label--request ${selected === 0 ? 'is-current' : ''}`}>YOUR REQUEST <ArrowRight size={13} /></span>
            <span className={`journey-arrow-label journey-arrow-label--reply ${selected === 1 ? 'is-current' : ''}`}><ArrowRight size={13} /> COACH’S DECISION</span>
            <div className={`journey-person journey-person--coach ${selected === 1 ? 'is-current' : ''}`}><span className="journey-avatar"><Users size={32} strokeWidth={1.3} /></span><strong>Your coach</strong><span>GUIDANCE FOR YOUR GAME.</span></div>
            <AnimatePresence mode="wait" initial={false}><motion.div key={selected} className="journey-center-status" initial={reduced ? false : { opacity: 0, scale: .85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .25 }}><StepIcon size={20} strokeWidth={1.5} /><span>{selected === 0 ? 'REQUEST' : selected === 1 ? 'RESPONSE' : 'NEXT STEPS'}</span></motion.div></AnimatePresence>
          </div>
          <div className="journey-explanation">
            <div className="journey-step-selector" role="group" aria-label="Private-course walkthrough">{steps.map((item, index) => <button key={item.title} type="button" onClick={() => { setPlaying(false); setSelected(index); }} aria-pressed={selected === index} aria-controls="journey-step-description"><span>0{index + 1}</span>{item.title}{selected === index && <Check size={13} aria-hidden="true" />}</button>)}</div>
            <div id="journey-step-description" aria-live="polite" aria-atomic="true"><span className="journey-direction">{step.direction}</span><h3>{step.heading}</h3><p>{step.description}</p><div className="journey-state"><span />{step.status}</div></div>
          </div>
        </div>
        <p className="journey-note">Coach availability, approval and the deadlines shown in the app apply. This illustrates the request and confirmation flow; the website is currently under testing.</p>
      </div>
    </section>
    <section className="member-benefits" aria-labelledby="member-benefits-title">
      <div className="public-container">
        <FadeUp className="member-benefits-heading"><p className="app-kicker">LESS TO MANAGE. MORE TO ENJOY.</p><h2 id="member-benefits-title">Made for<br /><span>your club day.</span></h2><p>Small details that make getting to your next session feel simpler.</p></FadeUp>
        <div className="member-benefit-grid">{benefits.map(({ icon: Icon, label, title, text }, index) => <motion.article key={label} initial={reduced ? false : { opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .25 }} whileHover={reduced ? undefined : { y: -5 }} transition={{ duration: reduced ? 0 : .45, delay: reduced ? 0 : index % 3 * .07 }}><motion.div className="member-benefit-icon" whileHover={reduced ? undefined : { rotate: -8, scale: 1.08 }}><Icon size={27} strokeWidth={1.3} aria-hidden="true" /></motion.div><span>{label}</span><h3>{title}</h3><p>{text}</p></motion.article>)}</div>
      </div>
    </section>
  </>;
}
