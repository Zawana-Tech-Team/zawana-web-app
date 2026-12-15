import { ArrowUpRight, Monitor, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import './app-experience.css';
import './app-showcase.css';
import './apps-editorial.css';
import { FadeUp } from './Motion';

export function AppExperience() {
  return <section id="apps" className="app-experience" aria-labelledby="app-experience-title" tabIndex={-1}>
    <div className="public-container">
      <FadeUp className="app-experience-intro">
        <p className="app-kicker">THE ZAWANA, WITH YOU</p>
        <h2 id="app-experience-title">Your game.<br /><em>Your way in.</em></h2>
        <p>A little less planning. A little more play. Explore your ZAWANA experience on the web and in our upcoming mobile app.</p>
      </FadeUp>
      <div className="app-preview-grid">
        <Link to="/apps/web" className="app-preview-card app-preview-card--web">
          <div className="app-preview-copy"><span><Monitor size={17} aria-hidden="true" /> THE WEB EXPERIENCE</span><h3>Room for your next move.</h3><p>Your schedule, packages and bookings. All in one member space.</p><span className="app-preview-link">Explore the web app <ArrowUpRight size={20} aria-hidden="true" /></span></div>
          <div className="app-mini-browser"><div className="app-browser-bar" aria-hidden="true"><i /><i /><i /><span>THE ZAWANA / MEMBER SPACE</span></div><img src="/apps/web-dashboard.webp" alt="ZAWANA web member dashboard showing a demonstration schedule and package balance" width={1440} height={1000} loading="lazy" /></div>
          <div className="app-mini-browser app-mini-browser--secondary"><img src="/apps/web-private-course.webp" alt="ZAWANA member private-course selection" width={1440} height={1000} loading="lazy" /></div>
        </Link>
        <Link to="/apps/mobile" className="app-preview-card app-preview-card--mobile">
          <div className="app-preview-copy"><span><Smartphone size={17} aria-hidden="true" /> THE MOBILE EXPERIENCE <b>COMING SOON</b></span><h3>Take your club with you.</h3><p>A closer look at court booking, built for your phone.</p><span className="app-preview-link">Preview the mobile app <ArrowUpRight size={20} aria-hidden="true" /></span></div>
          <div className="app-mini-phone-pair"><div className="app-mini-phone"><img src="/apps/mobile-courts.webp" alt="ZAWANA mobile app court-booking screen with floor selection" width={390} height={844} loading="lazy" /></div><div className="app-mini-phone app-mini-phone--secondary"><img src="/apps/mobile-packages.webp" alt="ZAWANA mobile membership cards and session balances" width={390} height={844} loading="lazy" /></div></div>
        </Link>
      </div>
      <p className="app-preview-caption">Screens show demonstration data. The website is under testing; online submissions are not currently processed. Mobile release coming soon.</p>
    </div>
  </section>;
}
