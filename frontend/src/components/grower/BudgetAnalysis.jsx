import { Wallet } from "lucide-react";

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN");

export default function BudgetAnalysis({ data }) {
  if (!data) return null;

  const remaining =
    data.user_budget_inr - data.estimated_total_cost_inr;

  const percentage = data.user_budget_inr
    ? (data.estimated_total_cost_inr / data.user_budget_inr) * 100
    : 0;

  return (
    <section className="gn-panel">
      <p className="gn-eyebrow">GROW WITHIN YOUR MEANS</p>
      <h2>Budget overview</h2>

      <div className="gn-stat-grid">
        <div className="gn-stat-card">
          <Wallet size={23} />
          <span>Available budget</span>
          <strong>₹{money(data.user_budget_inr)}</strong>
        </div>

        <div className="gn-stat-card">
          <span>Estimated cost</span>
          <strong>₹{money(data.estimated_total_cost_inr)}</strong>
        </div>

        <div className="gn-stat-card">
          <span>{remaining >= 0 ? "Remaining budget" : "Over budget"}</span>
          <strong>₹{money(Math.abs(remaining))}</strong>
        </div>
      </div>

      <div className="gn-progress-label">
        <span>Budget utilization</span>
        <strong>{percentage.toFixed(1)}%</strong>
      </div>

      <div className="gn-progress">
        <div
          style={{
            width: `${Math.min(100, percentage)}%`,
            background: remaining < 0 ? "#b65b46" : undefined,
          }}
        />
      </div>

      <p className={remaining >= 0 ? "gn-success" : "gn-error"}>
        {remaining >= 0
          ? "Your farming plan is within budget."
          : "Your farming plan exceeds your budget."}
      </p>

      <small className="gn-muted">{data.note}</small>
    </section>
  );
}