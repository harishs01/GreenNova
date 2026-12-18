import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import "../styles/home.css";

import {
  Leaf,
  Menu,
  X,
  ArrowDown,
  ArrowUpRight,
  Ruler,
  Sun,
  Sprout,
} from "lucide-react";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export default function Home() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const pageRef = useRef(null);

  // Navbar scroll effect
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };

    handleScroll();

    window.addEventListener("scroll", handleScroll);

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // GSAP animations
  useEffect(() => {
    if (
      window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches
    ) {
      return;
    }

    const ctx = gsap.context(() => {
      // Hero text animation
      gsap.from(".hero-content > *", {
        opacity: 0,
        y: 35,
        duration: 1.1,
        stagger: 0.15,
        ease: "power3.out",
      });

      // Background parallax
      gsap.to(".hero-background", {
        yPercent: 8,
        ease: "none",

        scrollTrigger: {
          trigger: ".hero",
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });

      // Reveal sections while scrolling
      gsap.utils.toArray(".reveal").forEach((element) => {
        gsap.from(element, {
          opacity: 0,
          y: 45,
          duration: 0.9,
          ease: "power2.out",

          scrollTrigger: {
            trigger: element,
            start: "top 88%",
            once: true,
          },
        });
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={pageRef}>

      {/* ================= NAVBAR ================= */}

      <header
        className={`navbar ${scrolled ? "scrolled" : ""}`}
      >
        <Link to="/" className="brand">
          <Leaf size={30} strokeWidth={1.5} />
          <span>GREENNOVA</span>
        </Link>

        <nav
          className={`nav-links ${menuOpen ? "open" : ""}`}
        >
          <a
            href="#home"
            onClick={() => setMenuOpen(false)}
          >
            Home
          </a>

          <a
            href="#about"
            onClick={() => setMenuOpen(false)}
          >
            About
          </a>

          <a
            href="#process"
            onClick={() => setMenuOpen(false)}
          >
            Our Approach
          </a>

          <Link
            to="/login"
            onClick={() => setMenuOpen(false)}
          >
            Sign in
          </Link>

          <Link
            to="/register"
            className="nav-button"
            onClick={() => setMenuOpen(false)}
          >
            Get Started
          </Link>
        </nav>

        <button
          className="mobile-menu"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={26} /> : <Menu size={26} />}
        </button>
      </header>

      <main>

        {/* ================= HERO ================= */}

        <section className="hero" id="home">

          {/* Full-screen rooftop garden background */}
          <div className="hero-background" />

          {/* Soft overlay for text readability */}
          <div className="hero-overlay" />

          <div className="hero-content">

            <span className="eyebrow">
              A NEW WAY TO GROW
            </span>

            <h1>
              Small Spaces.
              <br />
              Greener Living.
            </h1>

            <p>
              Transform your balcony, terrace or rooftop
              into a thriving garden. Thoughtfully designed
              for your space, your lifestyle and a greener
              future.
            </p>

            <div className="hero-actions">

              <Link
                to="/register"
                className="primary-button"
              >
                Plan My Garden
                <ArrowUpRight size={19} />
              </Link>

              <a
                href="#about"
                className="secondary-button"
              >
                Discover GreenNova
              </a>

            </div>
          </div>

          <a
            href="#about"
            className="scroll-indicator"
          >
            <ArrowDown size={20} />
            <span>Scroll to explore</span>
          </a>

        </section>

        {/* ================= ABOUT ================= */}

        <section className="about-section" id="about">

          <div className="reveal">

            <span className="eyebrow">
              OUR PHILOSOPHY
            </span>

            <h2>
              A little space.
              <br />
              A world of possibilities.
            </h2>

          </div>

          <div className="about-description reveal">

            <p>
              You don't need acres of land to grow something
              meaningful. Every balcony, terrace and rooftop
              holds the potential to become a productive,
              sustainable garden.
            </p>

            <p>
              GreenNova helps you take the first step towards
              growing your own food, with guidance tailored
              to your environment and available resources.
            </p>

            <Link
              to="/register"
              className="text-link"
            >
              Begin your growing journey
              <ArrowUpRight size={18} />
            </Link>

          </div>

        </section>

        {/* ================= PARALLAX BANNER ================= */}

        <section className="garden-banner">

          <div className="banner-content reveal">

            <span className="eyebrow">
              GROW WITH PURPOSE
            </span>

            <h2>
              Good things grow
              <br />
              close to home.
            </h2>

          </div>

        </section>

        {/* ================= OUR APPROACH ================= */}

        <section className="process-section" id="process">

          <div className="section-heading reveal">

            <span className="eyebrow">
              THE GREENNOVA APPROACH
            </span>

            <h2>From space to sanctuary.</h2>

            <p>
              Three simple steps to begin your urban garden.
            </p>

          </div>

          <div className="process-grid">

            {/* Step 1 */}

            <article className="process-card reveal">

              <Ruler size={30} strokeWidth={1.3} />

              <span className="step-number">01</span>

              <h3>Discover your space</h3>

              <p>
                Understand your available space, sunlight,
                environment and growing preferences.
              </p>

            </article>

            {/* Step 2 */}

            <article className="process-card reveal">

              <Sun size={30} strokeWidth={1.3} />

              <span className="step-number">02</span>

              <h3>Design your garden</h3>

              <p>
                Explore suitable crops and personalized
                garden plans based on your space and needs.
              </p>

            </article>

            {/* Step 3 */}

            <article className="process-card reveal">

              <Sprout size={30} strokeWidth={1.3} />

              <span className="step-number">03</span>

              <h3>Grow with confidence</h3>

              <p>
                Follow practical cultivation guidance and
                enjoy the rewards of growing your own food.
              </p>

            </article>

          </div>

        </section>

        {/* ================= CALL TO ACTION ================= */}

        <section className="cta-section">

          <div className="reveal">

            <span className="eyebrow">
              YOUR GARDEN AWAITS
            </span>

            <h2>Make room for nature.</h2>

            <p>
              Your growing journey starts with a single step.
            </p>

            <Link
              to="/register"
              className="primary-button"
            >
              Get Started
              <ArrowUpRight size={18} />
            </Link>

          </div>

        </section>

      </main>

      {/* ================= FOOTER ================= */}

      <footer className="footer">

        <div>

          <Link to="/" className="brand">
            <Leaf size={28} strokeWidth={1.5} />
            GREENNOVA
          </Link>

          <p>Growing a greener tomorrow.</p>

        </div>

        <div className="footer-links">

          <a href="#home">Home</a>

          <a href="#about">About</a>

          <a href="#process">Our Approach</a>

          <Link to="/login">Sign in</Link>

        </div>

        <p className="copyright">
          © {new Date().getFullYear()} GreenNova.
          All rights reserved.
        </p>

      </footer>

    </div>
  );
}