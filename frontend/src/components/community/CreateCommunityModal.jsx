import { useState } from "react";
import { createCommunity } from "../../services/communityService";
import "../../styles/community/community.css";

export default function CreateCommunityModal({ onClose, onSuccess }) {
  const [form, setForm] = useState({
    name: "",
    description: "",
    location: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const data = await createCommunity({
        name: form.name.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
      });

      setCreated(data.community || data);
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : "Unable to create community. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(created.invite_code);
      setCopied(true);
    } catch {
      setError("Unable to copy. Please copy the code manually.");
    }
  };

  const handleClose = () => {
    if (loading) return;
    if (created) onSuccess?.();
    onClose();
  };

  return (
    <div className="community-modal-overlay">
      <div
        className="community-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-community-title"
      >
        <button
          type="button"
          className="community-modal-close"
          onClick={handleClose}
          disabled={loading}
          aria-label="Close"
        >
          ×
        </button>

        {!created ? (
          <>
            <span className="community-eyebrow">
              GROW TOGETHER
            </span>

            <h2 id="create-community-title">
              Create a Community
            </h2>

            <p>
              Bring local growers together and build a greener
              neighbourhood.
            </p>

            <form onSubmit={handleSubmit}>
              <label>Community Name</label>
              <input
                type="text"
                name="name"
                placeholder="Chennai Urban Growers"
                value={form.name}
                onChange={handleChange}
                required
                disabled={loading}
              />

              <label>Description</label>
              <textarea
                name="description"
                placeholder="Tell us about your community..."
                value={form.description}
                onChange={handleChange}
                rows={4}
                required
                disabled={loading}
              />

              <label>Location</label>
              <input
                type="text"
                name="location"
                placeholder="Chennai, Tamil Nadu"
                value={form.location}
                onChange={handleChange}
                required
                disabled={loading}
              />

              {error && (
                <div className="community-error">{error}</div>
              )}

              <button
                type="submit"
                className="community-primary-btn"
                disabled={
                  loading ||
                  !form.name.trim() ||
                  !form.description.trim() ||
                  !form.location.trim()
                }
              >
                {loading ? "Creating..." : "Create Community"}
              </button>
            </form>
          </>
        ) : (
          <div className="community-success">
            <div className="community-success-icon">✓</div>

            <h2 id="create-community-title">
              Community Created!
            </h2>

            <p>
              Your community is ready. Share your invitation
              code with other growers.
            </p>

            {created.invite_code ? (
              <>
                <div className="community-invite-code">
                  <span>YOUR INVITATION CODE</span>
                  <h3>{created.invite_code}</h3>

                  <button
                    type="button"
                    className="community-copy-btn"
                    onClick={copyCode}
                  >
                    {copied ? "Copied!" : "Copy Code"}
                  </button>
                </div>
              </>
            ) : (
              <p>View your community details for the invite code.</p>
            )}

            {error && (
              <div className="community-error">{error}</div>
            )}

            <button
              type="button"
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