import { Link } from "react-router-dom";
import OptimizedImage from "../OptimizedImage";
import { LocalizedTree } from "../../context/LanguageContext";
export function PhotographyHero() {
  return (
    <LocalizedTree>
      <section className="photography-hero" aria-labelledby="home-heading">
        <div className="photography-hero-copy">
          <p className="public-eyebrow">THE ZAWANA · THE ART OF PERFORMANCE</p>
          <h1 id="home-heading">
            A place to play.
            <br />
            <em>A reason to grow.</em>
          </h1>
          <p>
            From your first rally to your next personal best. Sport, strength
            and recovery, together at Zawana.
          </p>
          <div className="photography-actions">
            <Link to="/book/court" className="photography-primary">
              Explore our courts ↗
            </Link>
            <a href="#ecosystem" className="photography-secondary">
              Find your experience →
            </a>
          </div>
          <div className="photography-caption">
            <span>BUILT FOR YOUR EVERYDAY BEST</span>
            <span>SPORT · TRAIN · RECOVER</span>
          </div>
        </div>
        <figure className="photography-hero-image">
          <OptimizedImage
            src="/facilities/responsive/court-1280.webp"
            srcSet="/facilities/responsive/court-640.webp 640w, /facilities/responsive/court-1280.webp 1280w, /facilities/responsive/court-1920.webp 1920w"
            sizes="(max-width: 800px) 100vw, 55vw"
            alt="Indoor badminton courts at Zawana"
            width={1920}
            height={1440}
            loading="eager"
            fetchPriority="high"
          />
          <figcaption>INSIDE ZAWANA / OUR BADMINTON ARENA</figcaption>
        </figure>
      </section>
      <section
        id="arena"
        tabIndex={-1}
        className="photography-arena public-section"
        aria-labelledby="arena-heading"
      >
        <div className="public-container">
          <div className="photography-arena-heading">
            <p className="public-eyebrow">01 / YOUR PLACE TO PERFORM</p>
            <h2 id="arena-heading">
              More than a session.
              <br />
              Part of your rhythm.
            </h2>
            <p>
              Make room for movement. Our connected facilities bring your game,
              your training and your recovery into one place.
            </p>
          </div>
          <div className="photography-pair">
            {[
              [
                "gym",
                "Strength, on your terms.",
                "High-performance gym at Zawana",
                "/training",
              ],
              [
                "revive",
                "Recovery is part of the work.",
                "Recovery and rehabilitation facilities at Zawana",
                "/revive",
              ],
            ].map(([image, title, alt, href]) => (
              <Link to={href} key={image}>
                <OptimizedImage
                  src={`/facilities/responsive/${image}-1280.webp`}
                  srcSet={`/facilities/responsive/${image}-640.webp 640w, /facilities/responsive/${image}-1280.webp 1280w`}
                  sizes="(max-width: 640px) 100vw, 46vw"
                  alt={alt}
                  width={1280}
                  height={960}
                />
                <span>
                  {title} <b aria-hidden="true">↗</b>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </LocalizedTree>
  );
}
