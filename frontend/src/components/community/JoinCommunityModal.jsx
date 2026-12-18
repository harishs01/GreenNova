import { useState } from "react";
import { joinCommunity } from "../../services/communityService";
import "../../styles/community/community.css";

export default function JoinCommunityModal({ onClose, onSuccess }) {
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      await joinCommunity(inviteCode);
      setJoined(true);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : "Unable to join community."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    if (joined) onSuccess?.();
    onClose();
  };

  return (
    <div className="community-modal-overlay">
      <div className="community-modal">
        <button
          type="button"
          className="community-modal-close"
          onClick={handleClose}
          disabled={loading}
        >
          ×
        </button>

        {!joined ? (
          <>
            <span className="community-eyebrow">
              FIND YOUR PEOPLE
            </span>

            <h2>Join a Community</h2>

            <p>
              Enter the invitation code shared by your community.
            </p>

            <form onSubmit={handleSubmit}>
              <label>Invitation Code</label>

              <input
                className="community-join-input"
                placeholder="XXXXXXXX"
                value={inviteCode}
                maxLength={8}
                disabled={loading}
                onChange={(e) =>
                  setInviteCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 8)
                  )
                }
                required
              />

              <div className="community-code-counter">
                {inviteCode.length}/8 characters
              </div>

              {error && (
                <div className="community-error">{error}</div>
              )}

              <button
                type="submit"
                className="community-primary-btn"
                disabled={loading || inviteCode.length !== 8}
              >
                {loading ? "Joining..." : "Join Community"}
              </button>
            </form>
          </>
        ) : (
          <div className="community-success">
            <div className="community-success-icon">✓</div>
            <h2>Welcome to the Community!</h2>

            <button
              className="community-primary-btn"
              onClick={handleClose}
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}