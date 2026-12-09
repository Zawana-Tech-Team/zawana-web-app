import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { PublicNavigation } from '../components/home/PublicNavigation';
import {
  ClosingSection,
  PublicFooter
} from '../components/home/LandingSections';
import { PhotographyHero } from '../components/home/PhotographyHero';
import '../components/home/photography.css';
import { ServiceDestinations } from '../components/cinematic/ServiceDestinations';
import { MembershipExperience } from '../components/home/MembershipExperience';
import { CommunitySection } from '../components/home/CommunitySection';
import '../components/home/landing.css';
import '../components/cinematic/cinematic.css';

export function Home() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'ZAWANA — BEYOND THE GAME';
    return () => { document.title = previous; };
  }, []);
  useEffect(() => {
    if (!window.location.hash) return;
    const id = window.location.hash.slice(1);
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(id);
      target?.scrollIntoView({ behavior: 'instant' });
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return (
    <MotionConfig reducedMotion="always">
      <div className="zawana-public campaign-home photography-home">
        <a className="public-skip" href="#public-main">
          Skip to content
        </a>
        <PublicNavigation />
        <main id="public-main" tabIndex={-1}>
          <PhotographyHero />
          <ServiceDestinations />
          <MembershipExperience />
          <CommunitySection />
          <ClosingSection />
        </main>
        <PublicFooter />
      </div>
    </MotionConfig>
  );
}
