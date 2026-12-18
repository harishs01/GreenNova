import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getAuth } from "firebase/auth";

import { getCommunityDetails } from "../../services/communityService";
import { getCommunityOverview } from "../../services/communityOverviewService";

import AddMemberModal from "../../components/community/AddMemberModal";
import RemoveMemberModal from "../../components/community/RemoveMemberModal";
import ResourceMarketplace from "../../components/community/ResourceMarketplace";

import "../../styles/community/community-details.css";
import JointFarming from "../../components/community/JointFarming";
import CommunityFinance from "../../components/community/CommunityFinance";

const tabs = [
  { id: "overview", label: "Overview", icon: "◈" },
  { id: "members", label: "Members", icon: "👥" },
  { id: "resources", label: "Resources", icon: "📦" },
  { id: "joint-farming", label: "Joint Farming", icon: "🌱" },
  { id: "finance", label: "Finance", icon: "₹" },
];

export default function CommunityDetails() {
  const { communityId } = useParams();
  const navigate = useNavigate();

  const [community, setCommunity] = useState(null);
  const [members, setMembers] = useState([]);

  const [activeTab, setActiveTab] = useState("overview");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [copyStatus, setCopyStatus] = useState("");

  const [showAddMember, setShowAddMember] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);

  const [memberMessage, setMemberMessage] = useState("");

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // ==========================================
  // FETCH COMMUNITY DETAILS
  // ==========================================

  const fetchDetails = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getCommunityDetails(communityId);

      const details = data.community || data;

      setCommunity(details);

      setMembers(
        Array.isArray(data.members)
          ? data.members
          : Array.isArray(details.members)
            ? details.members
            : []
      );
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : "Unable to load community details."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveTab("overview");
    setCopyStatus("");
    setMemberMessage("");
    setShowAddMember(false);
    setSelectedMember(null);

    fetchDetails();
  }, [communityId]);

  // ==========================================
  // FETCH LIVE OVERVIEW STATISTICS
  // ==========================================

  useEffect(() => {
    if (!communityId || activeTab !== "overview") {
      return;
    }

    let cancelled = false;

    setOverview(null);
    setOverviewLoading(true);

    getCommunityOverview(communityId)
      .then((data) => {
        if (!cancelled) {
          setOverview(data);
        }
      })
      .catch((err) => {
        console.error("Overview error:", err);

        if (!cancelled) {
          setOverview({
            errors: ["Unable to load overview statistics."]
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOverviewLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [communityId, activeTab]);

  const formatOverviewCount = (value) => {
    if (overviewLoading) return "...";
    if (value === null || value === undefined) return "N/A";

    return String(value).padStart(2, "0");
  };

  const formatOverviewMoney = (value) => {
    if (overviewLoading) return "...";
    if (value === null || value === undefined) return "N/A";

    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(value);
  };

  // ==========================================
  // COPY INVITE CODE
  // ==========================================

  const handleCopyCode = async () => {
    if (!community?.invite_code) return;

    try {
      await navigator.clipboard.writeText(
        community.invite_code
      );

      setCopyStatus("Copied!");
    } catch {
      setCopyStatus("Unable to copy");
    }
  };

  // ==========================================
  // MEMBER MANAGEMENT SUCCESS
  // ==========================================

  const handleMemberSuccess = async (message) => {
    setShowAddMember(false);
    setSelectedMember(null);
    setMemberMessage(message);

    await fetchDetails();
  };

  // ==========================================
  // FORMAT JOINED DATE
  // ==========================================

  const formatDate = (value) => {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Not available";
    }

    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  // ==========================================
  // LOADING STATE
  // ==========================================

  if (loading) {
    return (
      <div className="cd-page">

        <div className="cd-loading">

          <div className="cd-spinner" />

          <h2>Loading your community...</h2>

          <p>Preparing your growing space.</p>

        </div>

      </div>
    );
  }

  // ==========================================
  // ERROR STATE
  // ==========================================

  if (error || !community) {
    return (
      <div className="cd-page">

        <div className="cd-error-state">

          <span>🌿</span>

          <h2>Unable to load community</h2>

          <p>
            {error || "Community not found."}
          </p>

          <button
            className="cd-primary-btn"
            onClick={fetchDetails}
          >
            Retry
          </button>

          <button
            className="cd-secondary-btn"
            onClick={() => navigate("/community-preview")}
          >
            Back to Communities
          </button>

        </div>

      </div>
    );
  }

  // ==========================================
  // CURRENT USER AND ADMIN PERMISSIONS
  // ==========================================

  const currentUser = getAuth().currentUser;

  const currentUserId = currentUser?.uid;

  const currentMember = members.find(
    (member) =>
      (member.uid || member.user_id) === currentUserId
  );

  const isAdmin = Boolean(
    currentUserId &&
      (
        community.admin_id === currentUserId ||
        currentMember?.role === "admin"
      )
  );

  const memberCount =
    community.member_count ?? members.length;

  // ==========================================
  // MAIN COMMUNITY WORKSPACE
  // ==========================================

  return (
    <div className="cd-page">

      {/* HEADER */}

      <header className="cd-header">

        <button
          className="cd-back-btn"
          onClick={() => navigate("/community-preview")}
        >
          ← Back to Communities
        </button>

        <div className="cd-brand">
          🌿 GreenNova
        </div>

      </header>

      {/* COMMUNITY HERO */}

      <section className="cd-hero">

        <div className="cd-hero-overlay" />

        <div className="cd-hero-content">

          <span className="cd-eyebrow">
            THE GREENHOUSE COLLECTIVE
          </span>

          <h1>{community.name}</h1>

          <p>
            {community.description ||
              "Growing together, one garden at a time."}
          </p>

          <div className="cd-hero-meta">

            <span>
              📍 {community.location || "Location not specified"}
            </span>

            <span>
              👥 {memberCount} growers
            </span>

            <span className="cd-role-badge">
              {isAdmin ? "Administrator" : "Member"}
            </span>

          </div>

        </div>

      </section>

      {/* COMMUNITY NAVIGATION */}

      <nav className="cd-tabs">

        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`cd-tab ${
              activeTab === tab.id ? "active" : ""
            }`}
            onClick={() => setActiveTab(tab.id)}
          >

            <span>{tab.icon}</span>

            {tab.label}

          </button>
        ))}

      </nav>

      <main className="cd-content">

        {/* ======================================
            OVERVIEW TAB
        ====================================== */}

        {activeTab === "overview" && (
          <>

            <div className="cd-section-heading">

              <span className="cd-eyebrow">
                COMMUNITY AT A GLANCE
              </span>

              <h2>Growing better, together.</h2>

              <p>
                Your shared space for collaboration,
                resource exchange and collective farming.
              </p>

            </div>

            <div className="cd-stats-grid">

              <div className="cd-stat-card">

                <span className="cd-stat-icon">👥</span>

                <small>Community members</small>

                <strong>
                  {String(memberCount).padStart(2, "0")}
                </strong>

              </div>

              <div className="cd-stat-card">

                <span className="cd-stat-icon">📦</span>

                <small>Shared resources</small>

                <strong>{formatOverviewCount(overview?.shared_resources)}</strong>

              </div>

              <div className="cd-stat-card">

                <span className="cd-stat-icon">🌱</span>

                <small>Active farming goals</small>

                <strong>{formatOverviewCount(overview?.active_farming_goals)}</strong>

              </div>

              <div className="cd-stat-card">

                <span className="cd-stat-icon">₹</span>

                <small>Accessible project revenue</small>

                <strong>{formatOverviewMoney(overview?.community_earnings)}</strong>

              </div>

            </div>

            {overview?.finance_partial && (
              <p className="cd-overview-notice">
                Revenue includes only accessible and successfully
                loaded farming projects.
              </p>
            )}

            {overview?.errors?.length > 0 && (
              <div className="cd-overview-notice" role="status">
                {overview.errors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            )}

            <div className="cd-overview-grid">

              {/* ABOUT COMMUNITY */}

              <section className="cd-panel">

                <span className="cd-eyebrow">
                  OUR COMMUNITY
                </span>

                <h2>About this community</h2>

                <p>
                  {community.description ||
                    "A shared space for urban growers to connect and collaborate."}
                </p>

                <div className="cd-info-row">

                  <span>Location</span>

                  <strong>
                    {community.location || "Not specified"}
                  </strong>

                </div>

                <div className="cd-info-row">

                  <span>Created on</span>

                  <strong>
                    {formatDate(community.created_at)}
                  </strong>

                </div>

                <div className="cd-info-row">

                  <span>Your role</span>

                  <strong>
                    {isAdmin ? "Administrator" : "Member"}
                  </strong>

                </div>

              </section>

              {/* INVITE CODE */}

              {community.invite_code && (
                <section className="cd-panel cd-invite-panel">

                  <span className="cd-eyebrow">
                    GROW YOUR COMMUNITY
                  </span>

                  <h2>Invite fellow growers</h2>

                  <p>
                    Share this unique invitation code
                    with other growers to help your
                    community grow.
                  </p>

                  <div className="cd-invite-code">
                    {community.invite_code}
                  </div>

                  <button
                    className="cd-primary-btn"
                    onClick={handleCopyCode}
                  >
                    {copyStatus || "Copy Invite Code"}
                  </button>

                </section>
              )}

            </div>

          </>
        )}

        {/* ======================================
            MEMBERS TAB
        ====================================== */}

        {activeTab === "members" && (
          <section className="cd-members-section">

            <div className="cd-members-header">

              <div>

                <span className="cd-eyebrow">
                  MEET YOUR COMMUNITY
                </span>

                <h2>Community members</h2>

                <p>
                  {memberCount} growers working
                  towards a greener future.
                </p>

              </div>

              {isAdmin && (
                <button
                  className="cd-primary-btn"
                  onClick={() => {
                    setMemberMessage("");
                    setShowAddMember(true);
                  }}
                >
                  + Add Member
                </button>
              )}

            </div>

            {/* SUCCESS MESSAGE */}

            {memberMessage && (
              <div className="cd-member-success">

                <span>✓ {memberMessage}</span>

                <button
                  onClick={() => setMemberMessage("")}
                  aria-label="Dismiss message"
                >
                  ×
                </button>

              </div>
            )}

            {/* MEMBERS LIST */}

            <div className="cd-members-list cd-member-list">

              {members.length === 0 ? (
                <div className="cd-empty-state">

                  <span>👥</span>

                  <h3>No members found</h3>

                  <p>
                    Community members will appear here.
                  </p>

                </div>
              ) : (
                members.map((member) => {
                  const memberUid =
                    member.uid || member.user_id;

                  const isSelf =
                    memberUid === currentUserId;

                  const canRemove =
                    isAdmin &&
                    Boolean(memberUid) &&
                    member.role !== "admin" &&
                    memberUid !== community.admin_id &&
                    !isSelf;

                  const memberName =
                    member.name || "Community grower";

                  return (
                    <article
                      className="cd-member-row cd-member"
                      key={memberUid}
                    >

                      <div className="cd-member-avatar">

                        {memberName.charAt(0).toUpperCase()}

                      </div>

                      <div className="cd-member-info">

                        <h3>

                          {memberName}

                          {isSelf && (
                            <span className="cd-you-badge cd-you-label">
                              You
                            </span>
                          )}

                        </h3>

                        <p>
                          {member.email ||
                            "Community grower"}
                        </p>

                        <small>
                          Joined {formatDate(member.joined_at)}
                        </small>

                      </div>

                      <span
                        className={`cd-member-role ${
                          member.role === "admin"
                            ? "admin"
                            : "member"
                        }`}
                      >

                        {member.role === "admin"
                          ? "Admin"
                          : "Member"}

                      </span>

                      {canRemove && (
                        <button
                          className="cd-remove-btn"
                          onClick={() => {
                            setMemberMessage("");
                            setSelectedMember(member);
                          }}
                        >
                          Remove
                        </button>
                      )}

                    </article>
                  );
                })
              )}

            </div>

            {/* ADMIN INFORMATION */}

            {isAdmin && (
              <div className="cd-admin-info cd-admin-panel">

                <span>🛡️</span>

                <div>

                  <h3>Administrator privileges</h3>

                  <p>
                    As the community administrator,
                    you can add registered growers
                    and remove regular members.
                    The administrator cannot be removed.
                  </p>

                </div>

              </div>
            )}

          </section>
        )}

        {/* ======================================
            RESOURCES TAB - PHASE 2
        ====================================== */}

        {activeTab === "resources" && (
          <ResourceMarketplace
            key={communityId}
            communityId={communityId}
          />
        )}

        {/* ======================================
            JOINT FARMING TAB - PHASE 3
        ====================================== */}

        {activeTab === "joint-farming" && (
          <JointFarming
            key={communityId}
            communityId={communityId}
            memberCount={memberCount}
          />
        )}

        {/* ======================================
            FINANCE TAB - PHASE 4
        ====================================== */}

        {activeTab === "finance" && (
          <CommunityFinance
            key={communityId}
            communityId={communityId}
            communityName={community.name}
          />
        )}

      </main>

      {/* ======================================
          ADD MEMBER MODAL
      ====================================== */}

      {isAdmin && showAddMember && (
        <AddMemberModal
          communityId={communityId}
          onClose={() => setShowAddMember(false)}
          onSuccess={handleMemberSuccess}
        />
      )}

      {/* ======================================
          REMOVE MEMBER MODAL
      ====================================== */}

      {isAdmin && selectedMember && (
        <RemoveMemberModal
          communityId={communityId}
          member={selectedMember}
          onClose={() => setSelectedMember(null)}
          onSuccess={handleMemberSuccess}
        />
      )}

    </div>
  );
}
