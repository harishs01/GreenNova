import { useState } from "react";
import { addCommunityMember } from "../../services/communityService";

export default function AddMemberModal({
  communityId,
  onClose,
  onSuccess,
}) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setError("");
    setLoading(true);

    try {
      await addCommunityMember(
        communityId,
        email.trim().toLowerCase()
      );
    } catch (err) {
      setError(
        typeof err.response?.data?.detail === "string"
          ? err.response.data.detail
          : "Unable to add member. Please try again."
      );
      setLoading(false);
      return;
    }

    setLoading(false);
    onSuccess("Member added successfully.");
  };

  return (
    <div className="cd-modal-overlay">
      <div
        className="cd-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cd-add-title"
      >
        <button
          className="cd-modal-close"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
        >
          ×
        </button>

        <div className="cd-modal-icon">🌱</div>

        <span className="cd-eyebrow">
          EXPAND YOUR GROWING NETWORK
        </span>

        <h2 id="cd-add-title">Add a new grower.</h2>

        <p>
          Enter the registered email address of the
          grower you want to add to your community.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="member-email">
            Grower's email address
          </label>

          <input
            id="member-email"
            type="email"
            placeholder="grower@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={loading}
            autoFocus
          />

          {error && (
            <div className="cd-modal-error" role="alert">
              {error}
            </div>
          )}

          <div className="cd-modal-actions">
            <button
              type="button"
              className="cd-secondary-btn"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="cd-primary-btn"
              disabled={loading}
            >
              {loading ? "Adding grower..." : "Add Member"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}