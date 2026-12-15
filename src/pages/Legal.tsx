import { Fragment, useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import terms from '../../legal/TERMS-OF-SERVICE.md?raw';
import privacy from '../../legal/PRIVACY-POLICY.md?raw';
import { PublicNavigation } from '../components/home/PublicNavigation';
import { PublicFooter } from '../components/home/LandingSections';
import '../components/home/landing.css';
import './legal.css';

// Deliberately render plain Markdown as React text; no raw HTML is accepted.
// These documents use headings, paragraphs and flat lists only.
const headingId = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function inline(text: string): ReactNode {
  return text.split(/(\[[A-Z][A-Z0-9 /,():;'.—-]*\])/g).map((part, i) =>
    /^\[[A-Z]/.test(part) ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>);
}
function Document({ source }: { source: string }) {
  return source.trim().split(/\n\s*\n/).slice(1).map((block, i) => {
    if (block.startsWith('## ')) { const title = block.slice(3); return <h2 key={i} id={headingId(title)}>{title}</h2>; }
    if (block.startsWith('- ')) return <ul key={i}>{block.split('\n').map((line, j) => <li key={j}>{inline(line.slice(2))}</li>)}</ul>;
    return <p key={i}>{inline(block.replace(/\n/g, ' '))}</p>;
  });
}
export function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const isTerms = kind === 'terms', title = isTerms ? 'Terms of Service' : 'Privacy Policy', source = isTerms ? terms : privacy;
  const contents = source.split('\n').filter(line => line.startsWith('## ')).map(line => line.slice(3));
  useEffect(() => { const previous = document.title; document.title = `${title} — ZAWANA`; return () => { document.title = previous; }; }, [title]);
  return <div className="zawana-public legal-page">
    <a className="public-skip" href="#public-main">Skip to content</a><PublicNavigation />
    <main id="public-main" tabIndex={-1}>
      <header className="legal-header public-container"><Link to="/" className="legal-back"><ArrowLeft size={15} aria-hidden="true" /> Back to the arena</Link><p className="legal-eyebrow">ZAWANA / LEGAL</p><h1>{title}</h1><p>Clear information for your time with ZAWANA.</p><nav aria-label="Legal documents"><Link to="/privacy" aria-current={!isTerms ? 'page' : undefined}>Privacy Policy</Link><Link to="/terms" aria-current={isTerms ? 'page' : undefined}>Terms of Service</Link></nav></header>
      <div className="legal-body public-container">
        <aside className="legal-contents"><nav aria-label="On this page"><span>ON THIS PAGE</span>{contents.map(heading => <a href={`#${headingId(heading)}`} key={heading}>{heading}</a>)}</nav><Link to="/apps">Explore the apps <ArrowUpRight size={15} aria-hidden="true" /></Link></aside>
        <article className="legal-document" aria-label={title}><div className="legal-draft-notice" role="note"><strong>Review draft — details awaiting confirmation</strong><p>This document reflects a source-code review dated 15 December 2026. Highlighted placeholders and reviewer notes remain open. It needs operator confirmation and qualified legal review before publication as a final policy.</p></div><Document source={source} /></article>
      </div>
    </main><PublicFooter />
  </div>;
}
