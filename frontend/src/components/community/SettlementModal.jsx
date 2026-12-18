import { useState } from "react";
import { updateSettlement } from "../../services/financeService";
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

export default function SettlementModal({
  communityId,
  projectId,
  finance,
  member,
  onClose,
  onSuccess,
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);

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

  const pendingCount = (
    finance.member_finance || []
  ).filter(
    (item) =>
      item.settlement_status === "pending"
  ).length;

  const isLastSettlement = pendingCount === 1;

  const canConfirm =
    finance.is_creator &&
    finance.finance_finalized &&
    finance.status === "fulfilled" &&
    member.settlement_status === "pending" &&
    Boolean(member.settlement_id) &&
    amount > 0;

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading || needsRefresh) return;

    setError("");

    if (!canConfirm) {
      setError(
        "This settlement is not eligible for payment confirmation."
      );
      return;
    }

    if (!confirmed) {
      setError(
        "Please confirm that the actual payment has been completed."
      );
      return;
    }

    setLoading(true);

    let result;

    try {
      result = await updateSettlement(
        communityId,
        projectId,
        member.settlement_id,
        {
          status: "paid",
        }
      );

    } catch (err) {
      const detail = err.response?.data?.detail;
      const status = err.response?.status;

      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map((item) => item.msg).join(", ")
            : "Unable to verify payment confirmation."
      );

      if (!status || status === 409 || status >= 500) {
        setNeedsRefresh(true);
      }

      setLoading(false);
      return;
    }

    try {
      await onSuccess(result);

    } catch {
      setNeedsRefresh(true);

      setError(
        "Payment was recorded, but the dashboard could not refresh."
      );

    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setLoading(true);

    try {
      await onSuccess({
        message: "Settlement records refreshed.",
      });

    } catch {
      setError(
        "Unable to refresh. Please reopen the Finance dashboard."
      );

    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="jf-modal-overlay">

      <div
        className="jf-modal pf-settlement-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settlement-modal-title"
      >

        {/* MODAL HEADER */}

        <div className="jf-modal-header">

          <div>
            <span className="jf-eyebrow">
              GROWER REVENUE SETTLEMENT
            </span>

            <h2 id="settlement-modal-title">
              Confirm Grower Payment
            </h2>

            <p>
              Confirm the payment made to this grower.
            </p>
          </div>

          <button
            type="button"
            className="jf-close"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            ×
          </button>

        </div>

        {/* GROWER INFORMATION */}

        <div className="pf-settlement-profile">

          <div className="pf-avatar">
            {member.name
              ?.charAt(0)
              .toUpperCase() || "G"}
          </div>

          <div>
            <h3>{member.name || "Grower"}</h3>

            <p>
              {member.uid === finance.my_finance?.uid
                ? "Your Settlement"
                : "Community Grower"}
            </p>
          </div>

          <span
            className={`pf-status ${
              member.settlement_status
            }`}
          >
            {member.settlement_status === "pending"
              ? "Payment Pending"
              : member.settlement_status}
          </span>

        </div>

        {/* PAYMENT SUMMARY */}

        <div className="pf-settlement-modal-metrics">

          <div>
            <small>Delivered Produce</small>

            <strong>
              {formatKg(member.total_delivered_kg)} kg
            </strong>
          </div>

          <div>
            <small>Finalized Revenue</small>

            <strong>
              {formatMoney(amount)}
            </strong>
          </div>

          <div>
            <small>Already Received</small>

            <strong>
              {formatMoney(received)}
            </strong>
          </div>

        </div>

        {/* AMOUNT TO PAY */}

        <div className="pf-revenue-preview">

          <span>Amount to Confirm</span>

          <h2>{formatMoney(balance)}</h2>

          <p>
            Full outstanding settlement amount
          </p>

        </div>

        {/* CROP BREAKDOWN */}

        {(member.crops || []).length > 0 && (
          <div className="pf-settlement-breakdown">

            <h3>Crop-wise Revenue Breakdown</h3>

            {member.crops.map((crop) => (
              <div
                className="pf-breakdown-row"
                key={crop.crop_name}
              >

                <div>
                  <strong>{crop.crop_name}</strong>

                  <small>
                    {formatKg(crop.delivered_kg)} kg
                    delivered
                  </small>
                </div>

                <strong>
                  {formatMoney(crop.revenue)}
                </strong>

              </div>
            ))}

          </div>
        )}

        {/* PAYMENT NOTICE */}

        <div className="jf-allocation">

          <strong>Important Payment Notice</strong>

          <p>
            GreenNova does not transfer money.
            Confirm this settlement only after
            completing the actual payment through
            cash, UPI or another agreed method.
          </p>

        </div>

        {/* LAST SETTLEMENT NOTICE */}

        {isLastSettlement && canConfirm && (
          <div className="pf-final-payment-notice">

            <span>🎉</span>

            <div>
              <strong>Final Project Settlement</strong>

              <p>
                Confirming this payment will complete
                all required settlements and automatically
                mark the project as Completed.
              </p>
            </div>

          </div>
        )}

        {!canConfirm && (
          <div className="jf-error">
            This settlement cannot be confirmed.
          </div>
        )}

        {/* CONFIRMATION FORM */}

        <form onSubmit={handleSubmit}>

          <label className="pf-confirm-checkbox">

            <input
              type="checkbox"
              checked={confirmed}
              disabled={
                loading ||
                needsRefresh ||
                !canConfirm
              }
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
            />

            <span>
              I confirm that{" "}
              <strong>
                {formatMoney(balance)}
              </strong>{" "}
              has been paid to{" "}
              <strong>
                {member.name || "this grower"}
              </strong>.
            </span>

          </label>

          {error && (
            <div
              className="jf-error"
              role="alert"
            >
              {error}
            </div>
          )}

          <div className="jf-modal-actions">

            <button
              type="button"
              className="jf-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>

            {needsRefresh ? (
              <button
                type="button"
                className="jf-primary"
                disabled={loading}
                onClick={handleRefresh}
              >
                {loading
                  ? "Refreshing..."
                  : "Refresh Settlement Status"}
              </button>
            ) : (
              <button
                type="submit"
                className="jf-primary"
                disabled={
                  loading ||
                  !confirmed ||
                  !canConfirm
                }
              >
                {loading
                  ? "Confirming Payment..."
                  : "Mark as Paid"}
              </button>
            )}

          </div>

        </form>

      </div>

    </div>
  );
}