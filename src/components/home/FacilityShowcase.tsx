import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import OptimizedImage from "../OptimizedImage";
import { EditorialReveal } from "../EditorialReveal";
import { LocalizedTree } from "../../context/LanguageContext";
const spaces = [
  {
    image: "revive",
    title: "Space to recover.",
    label: "REVIVE CLINIC",
    to: "/revive",
    alt: "Recovery and rehabilitation space at Zawana",
  },
  {
    image: "gx-studio",
    title: "Find your rhythm.",
    label: "THE TRAINING STUDIO",
    to: "/classes",
    alt: "The mirrored training studio at Zawana",
  },
  {
    image: "cafe",
    title: "Stay a little longer.",
    label: "ZAWANA CAFE",
    to: "/cafe-order",
    alt: "The cafe and gathering space at Zawana",
  },
];
export function FacilityShowcase() {
  return (
    <LocalizedTree>
      <section
        className="facility-showcase public-section"
        aria-labelledby="spaces-heading"
      >
        <div className="public-container">
          <div className="editorial-section-line">
            <p className="public-eyebrow">
              <span>03 /</span> INSIDE ZAWANA
            </p>
            <span>REAL SPACES. NEW POSSIBILITIES.</span>
          </div>
          <div className="spaces-heading">
            <h2 id="spaces-heading">
              YOUR WORLD.
              <br />
              <span>MORE OPEN.</span>
            </h2>
            <p>
              From the effort to the exhale.
              <br />
              Discover the spaces between your next milestones.
            </p>
          </div>
          <div className="facility-gallery">
            {spaces.map((space, i) => (
              <EditorialReveal
                key={space.image}
                as="article"
                className={`facility-story facility-story--${i + 1}`}
                delay={i * 0.06}
              >
                <Link
                  to={space.to}
                  className="facility-story-image"
                  aria-label={`Explore ${space.label}`}
                >
                  <OptimizedImage
                    src={`/facilities/responsive/${space.image}-1280.webp`}
                    srcSet={`/facilities/responsive/${space.image}-640.webp 640w, /facilities/responsive/${space.image}-1280.webp 1280w`}
                    sizes={
                      i === 0
                        ? "(max-width:767px) 100vw, 58vw"
                        : "(max-width:767px) 100vw, 35vw"
                    }
                    width={1280}
                    height={960}
                    alt={space.alt}
                  />
                  <span aria-hidden="true">
                    <ArrowUpRight size={24} />
                  </span>
                </Link>
                <p className="public-small">{space.label}</p>
                <h3>{space.title}</h3>
              </EditorialReveal>
            ))}
          </div>
        </div>
      </section>
    </LocalizedTree>
  );
}
