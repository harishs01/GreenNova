import { useState } from "react";
import { removeCommunityMember } from "../../services/communityService";

export default function RemoveMemberModal({
  communityId,
  member,
  onClose,
  onSuccess,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleRemove = async () => {
    if (loading) return;

    const uid = member.uid || member.user_id;

    if (!uid || member.role === "admin") {
      setError("This member cannot be removed.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      await removeCommunityMember(communityId, uid);
    } catch (err) {
      setError(
        typeof err.response?.data?.detail === "string"
          ? err.response.data.detail
          : "Unable to remove member. Please try again."
      );
      setLoading(false);
      return;
    }

    setLoading(false);
    onSuccess("Member removed successfully.");
  };

  return (
    <div className="cd-modal-overlay">
      <div
        className="cd-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cd-remove-title"
      >
        <button
          className="cd-modal-close"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
        >
          ×
        </button>

        <div className="cd-modal-icon cd-danger-icon">
          !
        </div>

        <span className="cd-eyebrow">
          COMMUNITY MANAGEMENT
        </span>

        <h2 id="cd-remove-title">Remove this grower?</h2>

        <p>
          Are you sure you want to remove{" "}
          <strong>{member.name || "this grower"}</strong>{" "}
          from your community?
        </p>

        <div className="cd-remove-warning">
          This grower will lose access to this community.
        </div>

        {error && (
          <div className="cd-modal-error" role="alert">
            {error}
          </div>
        )}

        <div className="cd-modal-actions">
          <button
            className="cd-secondary-btn"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>

          <button
            className="cd-danger-btn"
            onClick={handleRemove}
            disabled={loading}
          >
            {loading ? "Removing..." : "Remove Member"}
          </button>
        </div>
      </div>
    </div>
  );
}