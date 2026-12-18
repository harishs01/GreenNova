import { useState } from "react";
import SettlementModal from "./SettlementModal";
import "../../styles/community/finance.css";

const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

const statusLabels = {
  pending: "Payment Pending",
  paid: "Paid",
  not_required: "No Payment Required",
  not_finalized: "Not Finalized",
};

export default function SettlementManagement({
  communityId,
  projectId,
  finance,
  onSuccess,
}) {
  const [selectedMember, setSelectedMember] =
    useState(null);

  const [filter, setFilter] = useState("all");

  const members = finance.member_finance || [];

  const isCreator = Boolean(finance.is_creator);

  const isFinalized = Boolean(
    finance.finance_finalized
  );

  const pendingMembers = members.filter(
    (member) =>
      member.settlement_status === "pending"
  );

  const paidMembers = members.filter(
    (member) =>
      member.settlement_status === "paid"
  );

  const notRequiredMembers = members.filter(
    (member) =>
      member.settlement_status === "not_required"
  );

  const totalRevenue = Number(
    finance.total_revenue || 0
  );

  const totalPaid = Number(
    finance.total_paid || 0
  );

  const totalUnpaid = Number(
    finance.total_unpaid_revenue || 0
  );

  const paymentProgress =
    totalRevenue > 0
      ? Math.min(
          100,
          (totalPaid / totalRevenue) * 100
        )
      : 0;

  const visibleMembers = members.filter(
    (member) =>
      filter === "all" ||
      member.settlement_status === filter
  );

  const handleSuccess = async (result) => {
    setSelectedMember(null);
    await onSuccess(result);
  };

  if (!isFinalized) {
    return (
      <section className="pf-settlement">

        <div className="pf-section-heading">
          <div>
            <span className="pf-eyebrow">
              REVENUE DISTRIBUTION
            </span>

            <h2>Settlement Management</h2>
          </div>
        </div>

        <div className="jf-empty">

          <span className="pf-empty-icon">
            🤝
          </span>

          <h3>Awaiting Revenue Finalization</h3>

          <p>
            Settlement records will be generated
            after the project creator finalizes
            the collective revenue.
          </p>

        </div>

      </section>
    );
  }

  return (
    <section className="pf-settlement">

      {/* SETTLEMENT HERO */}

      <div className="pf-settlement-hero">

        <div>
          <span className="pf-eyebrow">
            TRANSPARENT REVENUE DISTRIBUTION
          </span>

          <h2>Settlement Management</h2>

          <p>
            Track individual grower payments
            and collective settlement progress.
          </p>
        </div>

        <div className="pf-settlement-hero-amount">
          <small>Total Revenue</small>

          <strong>
            {formatMoney(totalRevenue)}
          </strong>
        </div>

      </div>

      {/* SUMMARY CARDS */}

      <div className="pf-settlement-stats">

        <article className="pf-stat">
          <span className="pf-stat-icon">👥</span>

          <small>Total Settlements</small>

          <strong>{members.length}</strong>

          <p>Project participants</p>
        </article>

        <article className="pf-stat">
          <span className="pf-stat-icon">◷</span>

          <small>Pending Payments</small>

          <strong>
            {pendingMembers.length}
          </strong>

          <p>{formatMoney(totalUnpaid)} unpaid</p>
        </article>

        <article className="pf-stat">
          <span className="pf-stat-icon">✓</span>

          <small>Completed Payments</small>

          <strong>
            {paidMembers.length}
          </strong>

          <p>{formatMoney(totalPaid)} paid</p>
        </article>

        <article className="pf-stat">
          <span className="pf-stat-icon">₹</span>

          <small>No Payment Required</small>

          <strong>
            {notRequiredMembers.length}
          </strong>

          <p>Zero revenue settlements</p>
        </article>

      </div>

      {/* PAYMENT PROGRESS */}

      <article className="pf-progress-card">

        <div className="pf-progress-heading">

          <h3>Collective Payment Progress</h3>

          <strong>
            {paymentProgress.toFixed(1)}%
          </strong>

        </div>

        <div
          className="pf-track"
          role="progressbar"
          aria-label="Settlement progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={paymentProgress}
        >
          <div
            className="pf-fill"
            style={{
              width: `${paymentProgress}%`,
            }}
          />
        </div>

        <p>
          {formatMoney(totalPaid)} paid out of{" "}
          {formatMoney(totalRevenue)}
        </p>

      </article>

      {/* PROJECT COMPLETION */}

      {finance.status === "completed" && (
        <div className="pf-completion-banner">

          <span>🎉</span>

          <div>
            <h3>Project Successfully Completed</h3>

            <p>
              All required grower settlements
              have been confirmed.
            </p>
          </div>

        </div>
      )}

      {/* SECTION HEADER */}

      <div className="pf-section-heading">

        <div>
          <span className="pf-eyebrow">
            INDIVIDUAL SETTLEMENTS
          </span>

          <h2>Grower Payments</h2>

          <p>
            {isCreator
              ? "Confirm payments after transferring the actual amount."
              : "View individual revenue and payment status."}
          </p>
        </div>

      </div>

      {/* FILTERS */}

      <div className="pf-settlement-filters">

        {[
          {
            value: "all",
            label: "All Settlements",
          },
          {
            value: "pending",
            label: "Pending",
          },
          {
            value: "paid",
            label: "Paid",
          },
          {
            value: "not_required",
            label: "Not Required",
          },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            className={
              filter === item.value
                ? "active"
                : ""
            }
            onClick={() =>
              setFilter(item.value)
            }
          >
            {item.label}
          </button>
        ))}

      </div>

      {/* SETTLEMENT CARDS */}

      <div className="pf-settlement-grid">

        {visibleMembers.map((member) => {

          const status =
            member.settlement_status ||
            "not_finalized";

          const amount = Number(
            member.finalized_revenue || 0
          );

          const received = Number(
            member.received_revenue || 0
          );

          const balance = Math.max(
            0,
            amount - received
          );

          const isSelf =
            member.uid === finance.my_finance?.uid;

          const canConfirm =
            isCreator &&
            isFinalized &&
            finance.status === "fulfilled" &&
            status === "pending" &&
            amount > 0 &&
            Boolean(member.settlement_id);

          return (
            <article
              className="pf-settlement-card"
              key={member.uid}
            >

              <div className="pf-member-header">

                <div className="pf-avatar">
                  {member.name
                    ?.charAt(0)
                    .toUpperCase() || "G"}
                </div>

                <div>
                  <h3>
                    {member.name || "Grower"}
                  </h3>

                  <small>
                    {isSelf
                      ? "You"
                      : "Community Grower"}
                  </small>
                </div>

              </div>

              <span
                className={`pf-status ${status}`}
              >
                {statusLabels[status] || status}
              </span>

              <div className="pf-settlement-amount">

                <small>Finalized Revenue Share</small>

                <strong>
                  {formatMoney(amount)}
                </strong>

              </div>

              <div className="pf-member-metrics">

                <div>
                  <small>Delivered</small>

                  <strong>
                    {formatKg(
                      member.total_delivered_kg
                    )} kg
                  </strong>
                </div>

                <div>
                  <small>Received</small>

                  <strong>
                    {formatMoney(received)}
                  </strong>
                </div>

                <div>
                  <small>Balance</small>

                  <strong>
                    {formatMoney(balance)}
                  </strong>
                </div>

              </div>

              {canConfirm && (
                <button
                  type="button"
                  className="jf-primary pf-pay-button"
                  onClick={() =>
                    setSelectedMember(member)
                  }
                >
                  Confirm Payment
                </button>
              )}

              {status === "paid" && (
                <div className="pf-paid-message">
                  ✓ Payment successfully confirmed
                </div>
              )}

              {status === "not_required" && (
                <div className="pf-paid-message">
                  No outstanding payment
                </div>
              )}

              {!isCreator &&
                status === "pending" && (
                  <div className="pf-payment-note">
                    Awaiting payment confirmation
                    from the project creator.
                  </div>
                )}

            </article>
          );
        })}

      </div>

      {/* EMPTY FILTER RESULTS */}

      {visibleMembers.length === 0 && (
        <div className="jf-empty">

          <h3>No settlements found</h3>

          <p>
            No growers match the selected filter.
          </p>

        </div>
      )}

      {/* PAYMENT NOTICE */}

      <div className="jf-allocation">
        GreenNova records payment confirmations
        only. Actual money transfers must be
        completed externally using cash, UPI
        or another agreed payment method.
      </div>

      {/* SETTLEMENT MODAL */}

      {selectedMember && (
        <SettlementModal
          communityId={communityId}
          projectId={projectId}
          finance={finance}
          member={selectedMember}
          onClose={() =>
            setSelectedMember(null)
          }
          onSuccess={handleSuccess}
        />
      )}

    </section>
  );
}