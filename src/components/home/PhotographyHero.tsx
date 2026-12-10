import { Link } from "react-router-dom";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import OptimizedImage from "../OptimizedImage";
import { EditorialReveal } from "../EditorialReveal";
import { LocalizedTree } from "../../context/LanguageContext";
import { CourtLineGraphic } from './CourtLineGraphic';
export function PhotographyHero() {
  return (
    <LocalizedTree>
      <section className="photography-hero" aria-labelledby="home-heading">
        <figure className="photography-hero-image">
          <OptimizedImage
            src="/facilities/responsive/court-1920.webp"
            srcSet="/facilities/responsive/court-640.webp 640w, /facilities/responsive/court-1280.webp 1280w, /facilities/responsive/court-1920.webp 1920w"
            sizes="100vw"
            width={1920}
            height={1440}
            alt="The badminton arena at Zawana, Yangon"
            loading="eager"
            fetchPriority="high"
          />
          <figcaption>THE ZAWANA / YANGON, MYANMAR</figcaption>
        </figure>
        <CourtLineGraphic className="hero-court-signature" />
        <div className="photography-hero-copy">
          <div className="photography-hero-overline">
            <span>THE ART OF PERFORMANCE</span>
            <span>SPORT. STRENGTH. SELF.</span>
          </div>
          <h1 id="home-heading">
            <span>BUILT FOR</span>
            <em>MORE.</em>
          </h1>
          <div className="photography-hero-bottom">
            <p>
              Train harder. Play better.
              <br />
              Recover smarter.
            </p>
            <div className="photography-actions">
              <a href="#ecosystem" className="photography-primary">
                Explore Zawana <ArrowDown size={18} />
              </a>
              <Link to="/book/court" className="photography-secondary">
                Book your experience <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
        </div>
        <a
          className="photography-hero-discover"
          href="#arena"
          aria-label="Discover the Zawana philosophy"
        >
          <ArrowDown size={18} />
          <span>SCROLL TO EXPLORE</span>
        </a>
      </section>
      <section
        id="arena"
        tabIndex={-1}
        className="photography-arena public-section"
        aria-labelledby="arena-heading"
      >
        <div className="public-container">
          <div className="editorial-section-line">
            <p className="public-eyebrow">
              <span>01 /</span> A PLACE TO BECOME
            </p>
            <span>BEYOND THE GAME</span>
          </div>
          <div className="arena-editorial">
            <EditorialReveal className="arena-editorial-copy">
              <h2 id="arena-heading">
                RAISE
                <br />
                YOUR
                <br />
                <span>EVERYDAY.</span>
              </h2>
              <p>
                One more rally. One more rep. A moment to recover. Make room for
                what moves you.
              </p>
              <p className="arena-description">
                At Zawana, sport, training and wellness come together. A
                connected destination for your game, your goals and your
                community.
              </p>
              <Link className="editorial-link" to="/coaches">
                Meet your next coach <ArrowUpRight size={18} />
              </Link>
            </EditorialReveal>
            <EditorialReveal
              as="figure"
              className="arena-editorial-image"
              delay={0.08}
            >
              <OptimizedImage
                src="/facilities/responsive/gym-1280.webp"
                srcSet="/facilities/responsive/gym-640.webp 640w, /facilities/responsive/gym-1280.webp 1280w"
                sizes="(max-width:767px) 90vw, 48vw"
                width={1280}
                height={960}
                alt="Strength and conditioning equipment in the real Zawana gym"
              />
              <figcaption>
                <span>BUILT FOR YOUR NEXT LEVEL</span>
                <b>THE HIGH PERFORMANCE GYM</b>
              </figcaption>
            </EditorialReveal>
          </div>
        </div>
      </section>
    </LocalizedTree>
  );
}
