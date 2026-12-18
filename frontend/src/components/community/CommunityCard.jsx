export default function CommunityCard({ community, onOpen }) {
  return (
    <article className="gc-card">
      <div className="gc-card-image">
        <img
          src="/images/community/community-cover.png"
          alt="Urban balcony garden"
        />

        <span className="gc-role">
          {community.role === "admin" ? "Admin" : "Member"}
        </span>
      </div>

      <div className="gc-card-content">
        <span className="gc-eyebrow">
          YOUR GROWING NETWORK
        </span>

        <h2>{community.name}</h2>

        <p>
          {community.description ||
            "Grow, connect and cultivate together."}
        </p>

        <div className="gc-location">
          📍 {community.location || "Location not specified"}
        </div>

        <div className="gc-card-footer">
          <div className="gc-members">
            <div className="gc-avatar">🌱</div>
            <div className="gc-avatar">🌿</div>

            <span>
              {community.member_count ?? 0} growers
            </span>
          </div>

          <button
            className="gc-explore-btn"
            onClick={() => onOpen(community)}
          >
            Explore ↗
          </button>
        </div>
      </div>
    </article>
  );
}