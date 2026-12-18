import { useState, useEffect, useCallback } from "react";

import {
  getProjectFinance,
  finalizeProjectSettlements,
} from "../../services/financeService";

import RecordSaleModal from "./RecordSaleModal";
import SettlementManagement from "./SettlementManagement";

import "../../styles/community/finance.css";
import "../../styles/community/joint-farming.css";

const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

const getError = (err) => {
  const detail = err.response?.data?.detail;

  return typeof detail === "string"
    ? detail
    : Array.isArray(detail)
      ? detail.map((item) => item.msg).join(", ")
      : "Unable to complete the operation.";
};

const formatStatus = (status) =>
  String(status || "not_finalized")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function FinanceStat({ icon, label, value, description }) {
  return (
    <article className="pf-stat">
      <span className="pf-stat-icon">{icon}</span>

      <small>{label}</small>

      <strong>{value}</strong>

      <p>{description}</p>
    </article>
  );
}

export default function ProjectFinance({
  communityId,
  projectId,
  onProjectUpdate,
}) {
  const [finance, setFinance] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [showSale, setShowSale] = useState(false);
  const [showFinalize, setShowFinalize] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  const fetchFinance = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getProjectFinance(
        communityId,
        projectId
      );

      setFinance(data);

    } catch (err) {
      setError(getError(err));

    } finally {
      setLoading(false);
    }
  }, [communityId, projectId]);

  useEffect(() => {
    fetchFinance();
  }, [fetchFinance]);

  const handleSaleSuccess = async (result) => {
    setShowSale(false);

    setMessage(
      result?.message || "Sale recorded successfully."
    );

    await fetchFinance();

    if (onProjectUpdate) {
      await onProjectUpdate(result);
    }
  };
  const handleSettlementSuccess = async (result) => {
  setMessage(
    result?.message || "Settlement updated successfully."
  );

  await fetchFinance();

  if (onProjectUpdate) {
    await onProjectUpdate(result);
  }
};

  const handleFinalize = async () => {
    if (finalizing || !canFinalize) return;

    setFinalizing(true);
    setError("");

    try {
      const result = await finalizeProjectSettlements(
        communityId,
        projectId
      );

      setShowFinalize(false);

      setMessage(
        result?.message ||
          "Revenue distribution finalized successfully."
      );

      await fetchFinance();

      if (onProjectUpdate) {
        await onProjectUpdate(result);
      }

    } catch (err) {
      setError(getError(err));

    } finally {
      setFinalizing(false);
    }
  };

  if (loading) {
    return (
      <div className="jf-empty">
        <div className="jf-spinner" />
        <h3>Loading project finance...</h3>
      </div>
    );
  }

  if (!finance) {
    return (
      <div className="jf-empty">
        <h3>Unable to load project finance</h3>

        <p>{error}</p>

        <button
          className="jf-secondary"
          onClick={fetchFinance}
        >
          Retry
        </button>
      </div>
    );
  }

  const crops = finance.crop_finance || [];
  const members = finance.member_finance || [];
  const sales = finance.sales_history || [];

  const myFinance = finance.my_finance;

  const isCreator = Boolean(finance.is_creator);
  const isFinalized = Boolean(finance.finance_finalized);

  const totalRevenue = Number(finance.total_revenue || 0);
  const totalPaid = Number(finance.total_paid || 0);
  const totalUnsold = Number(finance.total_unsold_kg || 0);

  const totalDelivered = Number(
    finance.total_delivered_kg || 0
  );

  const totalSold = Number(finance.total_sold_kg || 0);

  const saleProgress =
    totalDelivered > 0
      ? Math.min(100, (totalSold / totalDelivered) * 100)
      : 0;

  const paymentProgress =
    totalRevenue > 0
      ? Math.min(100, (totalPaid / totalRevenue) * 100)
      : 0;

  const canRecordSale =
    isCreator &&
    finance.status === "fulfilled" &&
    !isFinalized &&
    totalUnsold > 0;

  const canFinalize =
    isCreator &&
    finance.status === "fulfilled" &&
    !isFinalized &&
    sales.length > 0 &&
    totalUnsold === 0;

  return (
    <div className="pf-page">

      {/* FINANCE HERO */}

      <section className="pf-hero">
        <div>
          <span className="pf-eyebrow">
            COLLECTIVE FARMING ECONOMY
          </span>

          <h2>Grow together. Earn together.</h2>

          <p>
            Track collective sales, individual earnings
            and transparent revenue distribution.
          </p>

          <div className="pf-hero-tags">
            <span>{finance.project_name}</span>

            <span>{formatStatus(finance.status)}</span>

            <span>
              {isCreator ? "Project Creator" : "Grower"}
            </span>
          </div>
        </div>

        <div className="pf-hero-revenue">
          <small>Total Project Revenue</small>

          <strong>{formatMoney(totalRevenue)}</strong>

          <span>Actual recorded sales</span>
        </div>
      </section>

      {/* MESSAGES */}

      {message && (
        <div className="jf-success">
          {message}

          <button
            type="button"
            className="jf-close"
            onClick={() => setMessage("")}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="jf-error">{error}</div>
      )}

      {/* REVENUE SUMMARY */}

      <section className="pf-stats-grid">

        <FinanceStat
          icon="₹"
          label="Total Revenue"
          value={formatMoney(totalRevenue)}
          description="Revenue from collective sales"
        />

        <FinanceStat
          icon="📦"
          label="Total Sold"
          value={`${formatKg(totalSold)} kg`}
          description="Successfully sold produce"
        />

        <FinanceStat
          icon="🌱"
          label="Unsold Stock"
          value={`${formatKg(totalUnsold)} kg`}
          description="Available for future sales"
        />

        <FinanceStat
          icon="✓"
          label="Total Paid"
          value={formatMoney(totalPaid)}
          description="Confirmed grower settlements"
        />

      </section>

      {/* PERSONAL EARNINGS */}

      {myFinance && (
        <section className="pf-personal">

          <div className="pf-section-heading">
            <div>
              <span className="pf-eyebrow">
                YOUR FARMING REWARDS
              </span>

              <h2>My Earnings</h2>

              <p>
                Revenue earned from your contribution.
              </p>
            </div>

            <span className="pf-status">
              {formatStatus(myFinance.settlement_status)}
            </span>
          </div>

          <div className="pf-personal-grid">

            <FinanceStat
              icon="🍅"
              label="My Delivered Produce"
              value={`${formatKg(
                myFinance.total_delivered_kg
              )} kg`}
              description="Your confirmed delivery"
            />

            <FinanceStat
              icon="₹"
              label="My Revenue Share"
              value={formatMoney(myFinance.total_revenue)}
              description="Calculated by GreenNova"
            />

            <FinanceStat
              icon="✓"
              label="Amount Received"
              value={formatMoney(
                myFinance.received_revenue
              )}
              description="Confirmed settlement payments"
            />

          </div>

        </section>
      )}

      {/* SALES AND PAYMENT PROGRESS */}

      <section className="pf-progress-grid">

        <article className="pf-progress-card">

          <div className="pf-progress-heading">
            <h3>Collective Sales Progress</h3>

            <strong>{saleProgress.toFixed(1)}%</strong>
          </div>

          <div className="pf-track">
            <div
              className="pf-fill"
              style={{ width: `${saleProgress}%` }}
            />
          </div>

          <p>
            {formatKg(totalSold)} /{" "}
            {formatKg(totalDelivered)} kg sold
          </p>

        </article>

        <article className="pf-progress-card">

          <div className="pf-progress-heading">
            <h3>Settlement Progress</h3>

            <strong>{paymentProgress.toFixed(1)}%</strong>
          </div>

          <div className="pf-track">
            <div
              className="pf-fill"
              style={{ width: `${paymentProgress}%` }}
            />
          </div>

          <p>
            {formatMoney(totalPaid)} /{" "}
            {formatMoney(totalRevenue)} paid
          </p>

        </article>

      </section>

      {/* CREATOR CONTROLS */}

      {isCreator && (
        <section className="pf-controls">

          <div className="pf-section-heading">
            <div>
              <span className="pf-eyebrow">
                CREATOR WORKSPACE
              </span>

              <h2>Finance Management</h2>

              <p>
                Manage collective sales and revenue.
              </p>
            </div>

            <button
              type="button"
              className="jf-secondary"
              onClick={fetchFinance}
            >
              Refresh
            </button>
          </div>

          <div className="pf-control-grid">

            <article className="pf-control-card">

              <span className="pf-control-icon">🧺</span>

              <h3>Record Project Sale</h3>

              <p>
                Record the actual quantity sold,
                buyer and selling price.
              </p>

              <button
                type="button"
                className="jf-primary"
                disabled={!canRecordSale}
                onClick={() => setShowSale(true)}
              >
                + Record Sale
              </button>

              {!canRecordSale && (
                <small>
                  {isFinalized
                    ? "Revenue has already been finalized."
                    : finance.status !== "fulfilled"
                      ? "Available after delivery fulfillment."
                      : "No remaining stock to sell."}
                </small>
              )}

            </article>

            <article className="pf-control-card">

              <span className="pf-control-icon">🤝</span>

              <h3>Finalize Revenue</h3>

              <p>
                Lock the recorded sales and generate
                individual grower settlements.
              </p>

              <button
                type="button"
                className="jf-primary"
                disabled={!canFinalize}
                onClick={() => setShowFinalize(true)}
              >
                {isFinalized
                  ? "Revenue Finalized"
                  : "Finalize Revenue"}
              </button>

              {!canFinalize && (
                <small>
                  {isFinalized
                    ? "Settlement records have been generated."
                    : finance.status !== "fulfilled"
                      ? "Project delivery must be fulfilled."
                      : sales.length === 0
                        ? "Record a sale first."
                        : "Sell all remaining stock first."}
                </small>
              )}

            </article>

          </div>

        </section>
      )}

      {/* CROP FINANCE */}

      <section className="pf-section">

        <div className="pf-section-heading">
          <div>
            <span className="pf-eyebrow">
              CROP PERFORMANCE
            </span>

            <h2>Crop-wise Revenue</h2>

            <p>
              Track sales and earnings for every crop.
            </p>
          </div>
        </div>

        <div className="pf-crop-grid">

          {crops.map((crop) => (
            <article
              className="pf-crop-card"
              key={crop.crop_name}
            >

              <div className="pf-crop-header">
                <span className="pf-control-icon">🌿</span>

                <h3>{crop.crop_name}</h3>
              </div>

              <div className="pf-crop-metrics">

                <div>
                  <small>Delivered</small>

                  <strong>
                    {formatKg(crop.delivered_kg)} kg
                  </strong>
                </div>

                <div>
                  <small>Sold</small>

                  <strong>
                    {formatKg(crop.sold_kg)} kg
                  </strong>
                </div>

                <div>
                  <small>Unsold</small>

                  <strong>
                    {formatKg(crop.unsold_kg)} kg
                  </strong>
                </div>

              </div>

              <div className="pf-crop-revenue">
                <small>Recorded Revenue</small>

                <strong>
                  {formatMoney(
                    crop.total_revenue ?? crop.revenue
                  )}
                </strong>
              </div>

            </article>
          ))}

        </div>

      </section>

      {/* MEMBER REVENUE */}

      <section className="pf-section">

        <div className="pf-section-heading">
          <div>
            <span className="pf-eyebrow">
              TRANSPARENT DISTRIBUTION
            </span>

            <h2>Grower Earnings</h2>

            <p>
              Revenue shares calculated by the backend.
            </p>
          </div>
        </div>

        <div className="pf-member-grid">

          {members.map((member) => (
            <article
              className="pf-member-card"
              key={member.uid}
            >

              <div className="pf-member-header">

                <div className="pf-avatar">
                  {member.name?.charAt(0).toUpperCase() ||
                    "G"}
                </div>

                <div>
                  <h3>{member.name || "Grower"}</h3>

                  <small>
                    {member.uid === myFinance?.uid
                      ? "You"
                      : "Project Participant"}
                  </small>
                </div>

              </div>

              <div className="pf-member-metrics">

                <div>
                  <small>Delivered</small>

                  <strong>
                    {formatKg(member.total_delivered_kg)} kg
                  </strong>
                </div>

                <div>
                  <small>Revenue Share</small>

                  <strong>
                    {formatMoney(member.total_revenue)}
                  </strong>
                </div>

                <div>
                  <small>Received</small>

                  <strong>
                    {formatMoney(member.received_revenue)}
                  </strong>
                </div>

              </div>

              <span
                className={`pf-status ${
                  member.settlement_status || "not_finalized"
                }`}
              >
                {formatStatus(member.settlement_status)}
              </span>

            </article>
          ))}

        </div>

      </section>

      {/* SALES HISTORY */}

      <section className="pf-section">

        <div className="pf-section-heading">
          <div>
            <span className="pf-eyebrow">
              TRANSACTION RECORDS
            </span>

            <h2>Sales History</h2>

            <p>
              Every recorded collective sale.
            </p>
          </div>
        </div>

        {sales.length === 0 ? (
          <div className="jf-empty">
            <span className="pf-empty-icon">🧾</span>

            <h3>No sales recorded yet</h3>

            <p>
              Project sales will appear here once recorded.
            </p>
          </div>
        ) : (
          <div className="pf-table-wrapper">

            <table className="pf-table">

              <thead>
                <tr>
                  <th>Crop</th>
                  <th>Buyer</th>
                  <th>Quantity</th>
                  <th>Price / kg</th>
                  <th>Revenue</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {sales.map((sale) => {
                  const date = new Date(sale.created_at);

                  return (
                    <tr key={sale.transaction_id}>

                      <td>{sale.crop_name}</td>

                      <td>
                        {sale.buyer_name || "Not specified"}
                      </td>

                      <td>
                        {formatKg(sale.quantity_kg)} kg
                      </td>

                      <td>
                        {formatMoney(sale.price_per_kg)}
                      </td>

                      <td>
                        <strong>
                          {formatMoney(sale.revenue)}
                        </strong>
                      </td>

                      <td>
                        {sale.created_at &&
                        !Number.isNaN(date.getTime())
                          ? date.toLocaleDateString("en-IN")
                          : "Not available"}
                      </td>

                    </tr>
                  );
                })}
              </tbody>

            </table>

          </div>
        )}

      </section>

      {/* SETTLEMENT SUMMARY */}
      {/* SETTLEMENT MANAGEMENT */}

    <SettlementManagement
        communityId={communityId}
        projectId={projectId}
        finance={finance}
        onSuccess={handleSettlementSuccess}
    />

      <section className="pf-settlement-summary">

        <span className="pf-eyebrow">
          REVENUE SETTLEMENT
        </span>

        <h2>
          {isFinalized
            ? "Revenue Distribution Finalized"
            : "Revenue Awaiting Finalization"}
        </h2>

        <div className="pf-stats-grid">

          <FinanceStat
            icon="₹"
            label="Total Revenue"
            value={formatMoney(totalRevenue)}
            description="Recorded project revenue"
          />

          <FinanceStat
            icon="✓"
            label="Paid"
            value={formatMoney(totalPaid)}
            description="Confirmed payments"
          />

          <FinanceStat
            icon="◷"
            label="Unpaid Revenue"
            value={formatMoney(finance.total_unpaid_revenue)}
            description="Revenue not yet marked as paid"
          />

        </div>

        <p>
          GreenNova tracks revenue distribution.
          Actual payments are made externally.
        </p>

      </section>

      {/* RECORD SALE MODAL */}

      {showSale && canRecordSale && (
        <RecordSaleModal
          communityId={communityId}
          projectId={projectId}
          finance={finance}
          onClose={() => setShowSale(false)}
          onSuccess={handleSaleSuccess}
        />
      )}

      {/* FINALIZE CONFIRMATION */}

      {showFinalize && (
        <div className="jf-modal-overlay">

          <div
            className="jf-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finalize-title"
          >

            <div className="jf-modal-header">
              <div>
                <span className="jf-eyebrow">
                  REVENUE DISTRIBUTION
                </span>

                <h2 id="finalize-title">
                  Finalize Project Revenue?
                </h2>
              </div>

              <button
                type="button"
                className="jf-close"
                disabled={finalizing}
                onClick={() => setShowFinalize(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="pf-revenue-preview">
              <small>Total Revenue</small>

              <h2>{formatMoney(totalRevenue)}</h2>

              <p>
                Distributed among {members.length} growers
              </p>
            </div>

            <div className="jf-allocation">
              Finalization locks further sales and creates
              individual settlement records. This action
              cannot be reversed through the dashboard.
            </div>

            {error && (
              <div className="jf-error">{error}</div>
            )}

            <div className="jf-modal-actions">

              <button
                type="button"
                className="jf-secondary"
                disabled={finalizing}
                onClick={() => setShowFinalize(false)}
              >
                Cancel
              </button>

              <button
                type="button"
                className="jf-primary"
                disabled={finalizing || !canFinalize}
                onClick={handleFinalize}
              >
                {finalizing
                  ? "Finalizing..."
                  : "Confirm Finalization"}
              </button>

            </div>

          </div>

        </div>
      )}

    </div>
  );
}