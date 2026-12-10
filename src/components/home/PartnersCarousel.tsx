import { ArrowUpRight } from "lucide-react";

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

/** Static partner directory: authentic supplied logos without continuous motion. */
export default function PartnersCarousel() {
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
      <div className="partners-directory" aria-label="Partner websites">
        {partners.map((partner) => (
          <a
            key={partner.name}
            href={partner.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Visit ${partner.name} website (opens in a new tab)`}
          >
            <img
              src={partner.logo}
              alt={partner.name}
              width={230}
              height={112}
              loading="lazy"
              decoding="async"
            />
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}
