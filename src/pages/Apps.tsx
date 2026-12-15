import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Monitor, Smartphone } from 'lucide-react';
import { PublicNavigation } from '../components/home/PublicNavigation';
import { PublicFooter } from '../components/home/LandingSections';
import { AppFeatureShowcase, AppPlatformShowcase } from '../components/home/AppFeatureShowcase';
import { MemberJourney } from '../components/home/MemberJourney';
import '../components/home/landing.css';
import '../components/home/app-experience.css';
import '../components/home/photography.css';
import '../components/home/apps-editorial.css';

export function Apps() {
  const mobile = useLocation().pathname === '/apps/mobile';
  useEffect(() => {
    const previous = document.title;
    document.title = `${mobile ? 'Mobile app · Coming soon' : 'Web app'} — ZAWANA`;
    return () => { document.title = previous; };
  }, [mobile]);
  return <div className="zawana-public photography-home app-landing">
    <a className="public-skip" href="#public-main">Skip to content</a>
    <PublicNavigation />
    <main id="public-main" tabIndex={-1}>
      <section className={`apps-hero ${mobile ? 'apps-hero--mobile' : ''}`} aria-labelledby="apps-title">
        <div className="apps-orbit apps-orbit--one" aria-hidden="true" /><div className="apps-orbit apps-orbit--two" aria-hidden="true" />
        <div className="public-container apps-hero-grid">
          <div className="apps-hero-copy">
            <Link className="apps-back" to="/">THE ARENA <ArrowUpRight size={14} aria-hidden="true" /></Link>
            <nav className="apps-platforms" aria-label="App platform">
              <NavLink to="/apps/web" className={() => !mobile ? 'is-active' : ''} aria-current={!mobile ? 'page' : undefined}><Monitor size={16} aria-hidden="true" /> Web app</NavLink>
              <NavLink to="/apps/mobile"><Smartphone size={16} aria-hidden="true" /> Mobile app <span>Soon</span></NavLink>
            </nav>
            <p className="app-kicker">YOUR CLUB. YOUR GAME. {mobile ? 'ON THE GO.' : 'IN ONE PLACE.'}</p>
            <h1 id="apps-title"><span>{mobile ? 'YOUR GAME.' : 'YOUR CLUB.'}</span><em>{mobile ? 'ON THE GO.' : 'ON TAP.'}</em></h1>
            <p className="apps-hero-description">{mobile ? 'From choosing your floor to finding your court. Meet the ZAWANA mobile experience, designed to move with you.' : 'Your next court. Your coaching journey. Your club calendar. A member space that brings it all together.'}</p>
            <div className="apps-hero-actions">{mobile ? <span className="apps-coming-soon"><span /> Mobile release coming soon</span> : <Link to="/login" className="apps-primary">Explore member sign-in <ArrowUpRight size={19} aria-hidden="true" /></Link>}<a href="#app-features" className="apps-secondary">Take a closer look <ArrowRight size={17} aria-hidden="true" /></a></div>
            <p className="apps-availability">{mobile ? 'The app is not published yet. Store links will be shared after release.' : 'Website under testing. Online bookings and submissions are not currently processed.'}</p>
            <div className="apps-hero-footnote"><span>THE ART OF PERFORMANCE</span><span>YANGON, MYANMAR</span></div>
          </div>
          <figure className={`apps-device-stage ${mobile ? 'apps-device-stage--mobile' : ''}`}>
            {mobile ? <><span className="apps-device-label">DESIGNED AROUND YOUR NEXT SESSION</span><div className="apps-companion-phone apps-companion-phone--left"><img src="/apps/mobile-times.webp" width={390} height={844} alt="Mobile booking time selection preview" loading="lazy" /></div><div className="apps-companion-phone apps-companion-phone--right"><img src="/apps/mobile-packages.webp" width={390} height={844} alt="Mobile active packages preview" loading="lazy" /></div><div className="apps-phone"><img src="/apps/mobile-courts.webp" width={390} height={844} alt="Actual ZAWANA mobile interface: an illustrated arena with 2nd and 6th floor court selection" fetchPriority="high" /></div><div className="apps-floating-note"><span>01 / YOUR COURT</span><strong>Find your floor.<br />Make your move.</strong></div></> : <><div className="apps-browser"><div className="app-browser-bar" aria-hidden="true"><i /><i /><i /><span>THE ZAWANA / MEMBER SPACE</span></div><img src="/apps/web-dashboard.webp" width={1440} height={1000} alt="Actual ZAWANA web dashboard with a demonstration member's upcoming court booking and package balances" fetchPriority="high" /></div><div className="apps-web-companion"><img src="/apps/web-private-course.webp" width={1440} height={1000} alt="Member private-course and coach selection preview" loading="lazy" /></div><span className="apps-device-label">A CLEARER VIEW OF YOUR CLUB DAY</span></>}
            <figcaption>Actual application screen · Demonstration data</figcaption>
          </figure>
        </div>
      </section>
      <AppFeatureShowcase />
      <MemberJourney />
      <AppPlatformShowcase mobile={mobile} />
      <div className="apps-trust-wrap"><div className="public-container"><p className="apps-trust-note">Your information. Clear terms. Read our <Link to="/privacy">Privacy Policy</Link> and <Link to="/terms">Terms of Service</Link>. Both are currently marked as review drafts.</p></div></div>
    </main>
    <PublicFooter lightSurface />
  </div>;
}
