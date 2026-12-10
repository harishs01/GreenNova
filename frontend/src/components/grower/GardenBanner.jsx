import { ArrowUpRight } from "lucide-react";

export default function GardenBanner({ onStart }) {
  return (
    <section className="gn-garden-banner">
      <div className="gn-banner-content">
        <p className="gn-eyebrow">A NEW WAY TO GROW</p>

        <h2>
          Your space.
          <br />
          Your green future.
        </h2>

        <p>
          Transform your balcony or terrace into a thriving
          garden with intelligent, personalized farming advice.
        </p>

        <button className="gn-primary-btn" onClick={onStart}>
          Plan My Garden
          <ArrowUpRight size={18} />
        </button>
      </div>
    </section>
  );
}