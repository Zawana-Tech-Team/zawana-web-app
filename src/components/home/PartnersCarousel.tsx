import { useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";

const partners = [
  {
    name: "Myanmar Airways International",
    logo: "/partners/partner-1.png",
    href: "https://www.maiair.com/",
  },
  {
    name: "ROYAL-D",
    logo: "/partners/partner-2.PNG",
    href: "https://sites.google.com/view/royal-d/home",
  },
  {
    name: "LI-NING",
    logo: "/partners/partner-3.PNG",
    href: "https://en.lining.com/",
  },
  {
    name: "Hundred",
    logo: "/partners/partner-4.PNG",
    href: "https://us.hndrd.co/",
  },
];

/** Sliding partner strip with keyboard/hover pause and a static reduced-motion view. */
export default function PartnersCarousel() {
  const [paused, setPaused] = useState(false);
  return (
    <section
      className="partners-section"
      aria-labelledby="trusted-partners-heading"
    >
      <div className="partners-directory-heading">
        <div>
          <p className="public-eyebrow">THE PEOPLE BESIDE US</p>
          <h2 id="trusted-partners-heading">In good company.</h2>
        </div>
        <p>
          Connected through sport.
          <br />
          Stronger together.
        </p>
      </div>
      <div className="partners-slider-controls">
        <button
          type="button"
          className="partners-motion-toggle"
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? (
            <Play size={14} aria-hidden="true" />
          ) : (
            <Pause size={14} aria-hidden="true" />
          )}
          {paused ? "Resume partner logos" : "Pause partner logos"}
        </button>
      </div>
      <div className="partners-marquee" aria-label="Partner websites">
        <div
          className="partners-marquee-track"
          style={{ animationPlayState: paused ? "paused" : "running" }}
        >
          {[false, true].map((duplicate) => (
            <div
              key={String(duplicate)}
              className="partners-marquee-group"
              aria-hidden={duplicate || undefined}
            >
              {partners.map((partner) => {
                const artwork = (
                  <>
                    <img
                      src={partner.logo}
                      alt={duplicate ? "" : partner.name}
                      width={230}
                      height={112}
                      loading="lazy"
                      decoding="async"
                    />
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </>
                );
                return duplicate ? (
                  <div className="partner-slide" key={partner.name}>
                    {artwork}
                  </div>
                ) : (
                  <a
                    className="partner-slide"
                    key={partner.name}
                    href={partner.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Visit ${partner.name} website (opens in a new tab)`}
                  >
                    {artwork}
                  </a>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
