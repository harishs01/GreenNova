import { Sprout } from "lucide-react";

export default function LoadingState() {
  return (
    <section className="gn-panel gn-loading" role="status">
      <div className="gn-loader">
        <Sprout size={36} />
      </div>

      <p className="gn-eyebrow">GROWING YOUR IDEAS</p>
      <h2>Creating your farming plan...</h2>

      <p className="gn-muted">
        Our AI advisor is analyzing your growing space,
        local weather, suitable crops and available budget.
      </p>

      <div className="gn-loading-bar">
        <div />
      </div>

      <small>This may take a few moments.</small>
    </section>
  );
}