import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Mail, Phone } from 'lucide-react';
import { PublicNavigation } from '../components/home/PublicNavigation';
import { PublicFooter } from '../components/home/LandingSections';
import '../components/home/landing.css';
import '../components/home/photography.css';
import './support.css';

export function Support() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'Support — ZAWANA';
    return () => { document.title = previous; };
  }, []);

  return <div className="zawana-public photography-home support-page">
    <a className="public-skip" href="#public-main">Skip to content</a>
    <PublicNavigation />
    <main id="public-main" className="public-container support-main" tabIndex={-1}>
      <header className="support-heading">
        <p>ZAWANA / SUPPORT</p>
        <h1>A little help.<br /><span>Back to your game.</span></h1>
        <p>Questions about your account, a booking or the app? Get in touch with the ZAWANA team.</p>
      </header>
      <section className="support-contact-grid" aria-label="Contact support">
        <a href="mailto:zawana4994@gmail.com?subject=ZAWANA%20support"><Mail size={24} strokeWidth={1.5} aria-hidden="true" /><div><h2>Email the team</h2><span>zawana4994@gmail.com</span></div><ArrowUpRight size={20} aria-hidden="true" /></a>
        <a href="tel:+959447974995"><Phone size={24} strokeWidth={1.5} aria-hidden="true" /><div><h2>Call the arena</h2><span>+95 9 447 974 995</span></div><ArrowUpRight size={20} aria-hidden="true" /></a>
      </section>
      <section className="support-questions" aria-labelledby="support-questions-title">
        <h2 id="support-questions-title">A few quick answers.</h2>
        <details><summary>I need help signing in</summary><p>Use <Link to="/forgot-password">password recovery</Link> if you have forgotten your password. If you use Google or Apple, use the same sign-in method as before. Contact the team if you still cannot access your account.</p></details>
        <details><summary>Where can I check my booking?</summary><p>Sign in and open <Link to="/bookings">your bookings</Link> to see the current status. A private-course request awaiting coach approval is still pending. Follow the next steps and deadlines shown in the app.</p></details>
        <details><summary>How do I change or cancel a session?</summary><p>Open the booking and follow the available change or cancellation options. Availability and booking rules apply. Paid cancellations and refunds require staff review; contact the arena if you need help.</p></details>
        <details><summary>Something in the app is not working</summary><p>Email us with a short description, the page or screen name, and your device or browser. A screenshot can help—hide personal or payment details first. Never include a password or verification code.</p></details>
      </section>
      <p className="support-note">The website is currently under testing. Please contact the arena to confirm any real booking or payment arrangements.</p>
    </main>
    <PublicFooter lightSurface />
  </div>;
}
