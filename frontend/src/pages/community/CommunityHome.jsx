import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

import CreateCommunityModal from "../../components/community/CreateCommunityModal";
import JoinCommunityModal from "../../components/community/JoinCommunityModal";
import CommunityCard from "../../components/community/CommunityCard";

import { getMyCommunities } from "../../services/communityService";

import "../../styles/community/community.css";

export default function CommunityHome() {
  const navigate = useNavigate();

  const [modal, setModal] = useState(null);
  const [communities, setCommunities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  // Back to Grower Dashboard
  const handleBackToDashboard = () => {
    navigate("/grower/dashboard");
  };

  // Fetch communities
  const fetchCommunities = async () => {
    try {
      setLoading(true);
      setError("");

      const data = await getMyCommunities();

      const list = Array.isArray(data)
        ? data
        : data.communities;

      if (!Array.isArray(list)) {
        throw new Error("Unexpected community response");
      }

      setCommunities(list);
    } catch (err) {
      console.error(err);
      setError("Unable to load your communities.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCommunities();
  }, []);

  // Refresh after creating or joining
  const handleSuccess = () => {
    fetchCommunities();
  };

  // Open individual community workspace
  const handleOpenCommunity = (community) => {
    const communityId =
      community.community_id || community.id;

    if (!communityId) {
      alert("Community ID not found.");
      return;
    }

    navigate(`/community/${communityId}`);
  };

  // Community statistics
  const totalMembers = communities.reduce(
    (total, community) =>
      total + Number(community.member_count || 0),
    0
  );

  const adminCount = communities.filter(
    (community) => community.role === "admin"
  ).length;

  // Search functionality
  const filteredCommunities = communities.filter(
    (community) =>
      `${community.name || ""} ${community.location || ""}`
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  return (
    <main className="gc-page">

      {/* Page Branding */}

      <header className="gc-header">

        <div className="gc-brand">
          <span>🌿</span>
          GREENNOVA COLLECTIVE
        </div>

        <div className="gc-header-actions">

          <span className="gc-header-label">
            THE GROWER NETWORK
          </span>

          <button
            type="button"
            className="gc-back-dashboard"
            onClick={handleBackToDashboard}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5" />
              <path d="M12 19l-7-7 7-7" />
            </svg>

            Back to Grower Dashboard
          </button>

        </div>

      </header>

      {/* Cinematic Hero */}

      <section className="gc-hero">
        <div className="gc-hero-content">

          <span className="gc-eyebrow">
            CULTIVATING CONNECTIONS
          </span>

          <h1>
            Great gardens
            <br />
            <em>grow together.</em>
          </h1>

          <p>
            A space for curious growers, shared ambitions
            and greener neighbourhoods.
          </p>

          <div className="gc-hero-actions">

            <button
              className="gc-create-btn"
              onClick={() => setModal("create")}
            >
              + Create a community
            </button>

            <button
              className="gc-join-btn"
              onClick={() => setModal("join")}
            >
              Join with invite code ↗
            </button>

          </div>
        </div>

        <span className="gc-hero-caption">
          GROW LOCALLY. THRIVE COLLECTIVELY.
        </span>
      </section>

      {/* Live Statistics */}

      <section className="gc-stats">

        <div className="gc-stat">
          <span className="gc-stat-icon">🌱</span>

          <div>
            <h2>
              {loading || error
                ? "\u2014"
                : String(communities.length).padStart(2, "0")}
            </h2>

            <p>Your communities</p>
          </div>
        </div>

        <div className="gc-stat gc-stat-earth">
          <span className="gc-stat-icon">👥</span>

          <div>
            <h2>
              {loading || error
                ? "\u2014"
                : String(totalMembers).padStart(2, "0")}
            </h2>

            <p>Total memberships</p>
          </div>
        </div>

        <div className="gc-stat gc-stat-light">
          <span className="gc-stat-icon">🌿</span>

          <div>
            <h2>
              {loading || error
                ? "\u2014"
                : String(adminCount).padStart(2, "0")}
            </h2>

            <p>Communities you lead</p>
          </div>
        </div>

      </section>

      {/* My Communities */}

      <section className="gc-communities">

        <div className="gc-section-header">

          <div>
            <span className="gc-eyebrow">
              YOUR LITTLE CORNER OF GREEN
            </span>

            <h2>My Communities</h2>

            <p>Your growing network, all in one place.</p>
          </div>

          <input
            className="gc-search"
            type="search"
            placeholder="Search communities..."
            aria-label="Search communities"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

        </div>

        {/* Loading State */}

        {loading && (
          <div className="gc-empty">
            Loading your communities...
          </div>
        )}

        {/* Error State */}

        {!loading && error && (
          <div className="community-error">
            {error}

            <button onClick={fetchCommunities}>
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}

        {!loading && !error && communities.length === 0 && (
          <div className="gc-empty">

            <span>🌱</span>

            <h3>Every garden starts with a seed.</h3>

            <p>
              Create or join a community to begin
              growing together.
            </p>

          </div>
        )}

        {/* No Search Results */}

        {!loading &&
          !error &&
          communities.length > 0 &&
          filteredCommunities.length === 0 && (
            <div className="gc-empty">
              No matching communities found.
            </div>
          )}

        {/* Community Cards */}

        {!loading && !error && (
          <div className="gc-grid">

            {filteredCommunities.map((community) => (
              <CommunityCard
                key={community.community_id || community.id}
                community={community}
                onOpen={handleOpenCommunity}
              />
            ))}

          </div>
        )}

      </section>

      {/* Bottom Invitation Banner */}

      <section className="gc-invitation">

        <div>
          <span className="gc-eyebrow">
            BETTER TOGETHER
          </span>

          <h2>Plant the seed of connection.</h2>

          <p>
            Connect with fellow growers and build
            something meaningful together.
          </p>
        </div>

        <span className="gc-invitation-icon">
          🌿
        </span>

      </section>

      {/* Create Community Modal */}

      {modal === "create" && (
        <CreateCommunityModal
          onClose={() => setModal(null)}
          onSuccess={handleSuccess}
        />
      )}

      {/* Join Community Modal */}

      {modal === "join" && (
        <JoinCommunityModal
          onClose={() => setModal(null)}
          onSuccess={handleSuccess}
        />
      )}

    </main>
  );
}