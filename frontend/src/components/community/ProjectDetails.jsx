import { useState, useEffect, useCallback } from "react";
import { getProjectDetails } from "../../services/projectService";
import ContributionModal from "./ContributionModal";
import ProjectManagement from "./ProjectManagement";
import HarvestModal from "./HarvestModal";
import DeliveryManagement from "./DeliveryManagement";
import ProjectFinance from "./ProjectFinance";
import "../../styles/community/joint-farming.css";

const formatKg = (value) => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const todayIST = () => {
  const parts = new Intl.DateTimeFormat("en-IN", {timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
};
function ProgressBar({ value, target, label }) {
  const progress = Number(target) > 0 ? Math.min(100, Math.max(0, (Number(value || 0) / Number(target)) * 100)) : 0;
  return (
    <div className="jf-progress-section">
      <div className="jf-progress-heading"><span>{label}</span><strong>{Math.round(progress)}%</strong></div>
      <div className="jf-progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
        <div className="jf-progress-fill" style={{ width: `${progress}%` }} />
      </div>
      <small>{formatKg(value)} / {formatKg(target)} kg</small>
    </div>
  );
}
export default function ProjectDetails({ communityId, projectId, onBack }) {
  const [project, setProject] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedCrop, setSelectedCrop] = useState(null);
  const [selectedHarvestCrop, setSelectedHarvestCrop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const fetchDetails = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getProjectDetails(communityId, projectId);
      setProject(data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((item) => item.msg).join(", ") : "Unable to load project details.");
    } finally {
      setLoading(false);
    }
  }, [communityId, projectId]);
  useEffect(() => { fetchDetails(); }, [fetchDetails]);
  const handleSuccess = async (result) => {
    setSelectedCrop(null);
    setSelectedHarvestCrop(null);
    setMessage(result?.message || "Project updated successfully.");
    await fetchDetails();
  };
  const handleDeleted = () => { onBack(); };
  if (loading) {
    return <div className="jf-empty"><div className="jf-spinner" /><h3>Loading project workspace...</h3></div>;
  }
  if (error || !project) {
    return (
      <div className="jf-empty">

        <h2>Unable to load project</h2>

        <p>{error}</p>

        <button
          className="jf-secondary"
          onClick={fetchDetails}
        >
          Retry
        </button>

        <button
          className="jf-secondary"
          onClick={onBack}
        >
          Back to Projects
        </button>

      </div>
    );
  }

  // ==========================================
  // PROJECT DATA
  // ==========================================

  const crops = project.crops || [];

  const participants =
    project.participants || [];

  const round = Number(
    project.contribution_round
  );

  const totalTarget = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.target_kg || 0),
    0
  );

  const totalCommitted = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.committed_kg || 0),
    0
  );

  const totalHarvested = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.harvested_kg || 0),
    0
  );

  const totalDelivered = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.delivered_kg || 0),
    0
  );

  const expectedRevenue = crops.reduce(
    (sum, crop) =>
      sum +
      Number(crop.target_kg || 0) *
        Number(crop.expected_price_per_kg || 0),
    0
  );

  // ==========================================
  // PERSONAL CONTRIBUTION DATA
  // ==========================================

  const myContributions =
    project.my_contribution?.contributions || [];

  const myTotalCommitted = myContributions.reduce(
    (sum, crop) =>
      sum + Number(crop.committed_kg || 0),
    0
  );

  const myTotalHarvested = myContributions.reduce(
    (sum, crop) =>
      sum + Number(crop.harvested_kg || 0),
    0
  );

  const myTotalDelivered = myContributions.reduce(
    (sum, crop) =>
      sum + Number(crop.delivered_kg || 0),
    0
  );

  // ==========================================
  // PROJECT RULES
  // ==========================================

  const roundOneExpired =
    round === 1 &&
    todayIST() > project.contribution_deadline;

  const canContribute =
    project.is_participant &&
    project.status === "planning" &&
    !roundOneExpired;

  const canHarvest =
    project.is_participant &&
    project.status === "cultivating";

  // ==========================================
  // WORKSPACE TABS
  // ==========================================

  const tabs = [
    {
      id: "overview",
      label: "Overview",
    },
    {
      id: "contribution",
      label: "My Contribution",
    },
    {
      id: "participants",
      label: "Participants",
    },

    ...(project.is_participant
      ? [
          {
            id: "harvest",
            label: "My Harvest",
          },
        ]
      : []),

    ...(project.is_creator
      ? [
          {
            id: "management",
            label: "Management",
          },
          { id: "delivery", label: "Delivery" },
        ]
      : []),

    ...(project.is_participant
      ? [{ id: "finance", label: "Finance" }]
      : []),
  ];

  // ==========================================
  // MAIN WORKSPACE
  // ==========================================

  return (
    <div className="jf-page">

      <button
        className="jf-secondary"
        onClick={onBack}
      >
        ← Back to Projects
      </button>

      {/* PROJECT HERO */}

      <section className="jf-workspace-hero">

        <span className="jf-eyebrow">
          COLLECTIVE FARMING WORKSPACE
        </span>

        <h1>{project.name}</h1>

        <p>
          {project.description ||
            "Growing together towards a shared goal."}
        </p>

        <div className="jf-workspace-meta">

          <span>
            👥 {project.participant_count} growers
          </span>

          <span>
            🏪 {project.demand_source}
          </span>

          <span>
            🌱 {project.status}
          </span>

          {project.status === "planning" && (
            <span>Round {round}</span>
          )}

          {project.is_creator && (
            <span>Project Creator</span>
          )}

        </div>

      </section>

      {/* SUCCESS MESSAGE */}

      {message && (
        <div className="jf-success" role="status">

          <span>✓ {message}</span>

          <button
            onClick={() => setMessage("")}
            aria-label="Dismiss message"
          >
            ×
          </button>

        </div>
      )}

      {/* PROJECT STATISTICS */}

      <div className="jf-dashboard-stats">

        {[
          [
            "🌱",
            "Collective target",
            `${formatKg(totalTarget)} kg`,
          ],
          [
            "🤝",
            "Total committed",
            `${formatKg(totalCommitted)} kg`,
          ],
          [
            "👥",
            "Participants",
            project.participant_count,
          ],
          [
            "₹",
            "Expected revenue",
            expectedRevenue.toLocaleString(
              "en-IN",
              {
                style: "currency",
                currency: "INR",
                maximumFractionDigits: 2,
              }
            ),
          ],
        ].map(([icon, label, value]) => (

          <div
            className="jf-dashboard-stat"
            key={label}
          >
            <span>{icon}</span>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>

        ))}

      </div>

      {/* NAVIGATION */}

      <div className="jf-filters">

        {tabs.map((tab) => (

          <button
            key={tab.id}
            className={
              activeTab === tab.id
                ? "active"
                : ""
            }
            onClick={() =>
              setActiveTab(tab.id)
            }
          >
            {tab.label}
          </button>

        ))}

        <button onClick={fetchDetails}>
          ↻ Refresh
        </button>

      </div>

      {/* ======================================
          OVERVIEW TAB
      ====================================== */}

      {activeTab === "overview" && (
        <>

          <div className="jf-dashboard-heading">

            <div>
              <span className="jf-eyebrow">
                COLLECTIVE TARGETS
              </span>

              <h2>Crop progress</h2>

              <p>
                Contribution deadline:{" "}
                {project.contribution_deadline}
              </p>
            </div>

          </div>

          <div className="jf-workspace-crops">

            {crops.map((crop) => (

              <article
                className="jf-workspace-crop"
                key={crop.crop_name}
              >

                <span className="jf-workspace-crop-icon">
                  🌱
                </span>

                <h2>{crop.crop_name}</h2>

                <div className="jf-project-metrics">

                  <div>
                    <small>Target</small>

                    <strong>
                      {formatKg(crop.target_kg)} kg
                    </strong>
                  </div>

                  <div>
                    <small>Expected price</small>

                    <strong>
                      ₹{crop.expected_price_per_kg}/kg
                    </strong>
                  </div>

                </div>

                <ProgressBar
                  value={crop.committed_kg}
                  target={crop.target_kg}
                  label="Contribution"
                />

                <ProgressBar
                  value={crop.harvested_kg}
                  target={crop.target_kg}
                  label="Harvest"
                />

                <ProgressBar
                  value={crop.delivered_kg}
                  target={crop.target_kg}
                  label="Delivery"
                />

                <div className="jf-allocation">
                  Delivery deadline:{" "}
                  {crop.delivery_deadline}
                </div>

              </article>

            ))}

          </div>

        </>
      )}

      {/* ======================================
          MY CONTRIBUTION TAB
      ====================================== */}

      {activeTab === "contribution" && (
        <>

          <div className="jf-dashboard-heading">

            <div>

              <span className="jf-eyebrow">
                YOUR GARDEN, YOUR CONTRIBUTION
              </span>

              <h2>My contribution</h2>

              <p>
                Manage your individual farming
                commitments.
              </p>

            </div>

          </div>

          {!project.is_participant && (
            <div className="jf-allocation">
              You are not a participant in this project.
            </div>
          )}

          {roundOneExpired &&
            project.status === "planning" && (

              <div className="jf-allocation">
                Round 1 has ended. Awaiting the
                project creator's next action.
              </div>

            )}

          {round === 2 &&
            project.status === "planning" && (

              <div className="jf-allocation">
                Round 2 is active. You can increase
                your existing commitment to help
                complete the collective target.
                Existing commitments cannot be reduced.
              </div>

            )}

          {project.status !== "planning" && (

            <div className="jf-allocation">
              Contribution editing is closed.
            </div>

          )}

          {project.is_participant && (

            <div className="jf-workspace-crops">

              {crops.map((crop) => {

                const personal =
                  myContributions.find(
                    (item) =>
                      item.crop_name === crop.crop_name
                  );

                const committed = Number(
                  personal?.committed_kg || 0
                );

                const remaining = Number(
                  crop.remaining_commitment_kg || 0
                );

                const maximumContribution =
                  round === 1
                    ? Math.min(
                        Number(
                          crop.individual_limit_kg || 0
                        ),
                        committed + remaining
                      )
                    : committed + remaining;

                return (

                  <article
                    className="jf-workspace-crop"
                    key={crop.crop_name}
                  >

                    <h2>🌱 {crop.crop_name}</h2>

                    <div className="jf-project-metrics">

                      <div>
                        <small>
                          {round === 1
                            ? "Round 1 limit"
                            : "Maximum total commitment"}
                        </small>

                        <strong>
                          {formatKg(
                            round === 1
                              ? crop.individual_limit_kg
                              : maximumContribution
                          )} kg
                        </strong>
                      </div>

                      <div>
                        <small>My commitment</small>

                        <strong>
                          {formatKg(committed)} kg
                        </strong>
                      </div>

                      <div>
                        <small>My harvest</small>

                        <strong>
                          {formatKg(
                            personal?.harvested_kg
                          )} kg
                        </strong>
                      </div>

                      <div>
                        <small>My delivery</small>

                        <strong>
                          {formatKg(
                            personal?.delivered_kg
                          )} kg
                        </strong>
                      </div>

                    </div>

                    <p>
                      Community remaining:{" "}
                      {formatKg(remaining)} kg
                    </p>

                    {canContribute && (

                      <button
                        className="jf-primary jf-explore-button"
                        disabled={
                          round === 2 &&
                          remaining <= 0
                        }
                        onClick={() =>
                          setSelectedCrop(crop)
                        }
                      >
                        {round === 2 &&
                        remaining <= 0
                          ? "Target Reached"
                          : committed > 0
                            ? "Update Contribution"
                            : "+ Add Contribution"}
                      </button>

                    )}

                  </article>

                );

              })}

            </div>

          )}

        </>
      )}

      {/* ======================================
          PARTICIPANTS TAB
      ====================================== */}

      {activeTab === "participants" && (
        <>

          <div className="jf-dashboard-heading">

            <div>

              <span className="jf-eyebrow">
                GROWING AS ONE
              </span>

              <h2>Project participants</h2>

              <p>
                {participants.length} growers
                in this project.
              </p>

            </div>

          </div>

          {participants.length === 0 && (
            <div className="jf-empty">
              <h3>No participants found</h3>
            </div>
          )}

          <div className="jf-participants">

            {participants.map((participant) => (

              <article
                className="jf-participant"
                key={participant.uid}
              >

                <div className="jf-participant-header">

                  <div className="jf-participant-avatar">
                    {(participant.name || "G")
                      .charAt(0)
                      .toUpperCase()}
                  </div>

                  <div>

                    <h3>
                      {participant.name ||
                        "Community grower"}
                    </h3>

                    <small>
                      {participant.is_creator
                        ? "Project Creator"
                        : "Participant"}
                    </small>

                    {participant.uid ===
                      project.my_contribution?.uid && (

                        <span className="jf-tag">
                          You
                        </span>

                      )}

                  </div>

                </div>

                {(participant.contributions || []).map(
                  (crop) => (

                    <div
                      className="jf-participant-crop"
                      key={crop.crop_name}
                    >

                      <strong>{crop.crop_name}</strong>

                      <span>
                        Committed:{" "}
                        {formatKg(crop.committed_kg)} kg
                      </span>

                      <span>
                        Harvested:{" "}
                        {formatKg(crop.harvested_kg)} kg
                      </span>

                      <span>
                        Delivered:{" "}
                        {formatKg(crop.delivered_kg)} kg
                      </span>

                    </div>

                  )
                )}

              </article>

            ))}

          </div>

        </>
      )}

      {/* ======================================
          MY HARVEST TAB
      ====================================== */}

      {activeTab === "harvest" &&
        project.is_participant && (
        <>

          <section className="jf-harvest-hero">

            <span className="jf-eyebrow">
              FROM GARDEN TO HARVEST
            </span>

            <h2>My Harvest</h2>

            <p>
              Track your harvest and contribute
              towards the collective farming goal.
            </p>

          </section>

          <div className="jf-dashboard-stats">

            {[
              [
                "🌱",
                "My commitment",
                `${formatKg(myTotalCommitted)} kg`,
              ],
              [
                "🧺",
                "My harvest",
                `${formatKg(myTotalHarvested)} kg`,
              ],
              [
                "📦",
                "My delivery",
                `${formatKg(myTotalDelivered)} kg`,
              ],
              [
                "🌿",
                "Community harvest",
                `${formatKg(totalHarvested)} kg`,
              ],
            ].map(([icon, label, value]) => (

              <div
                className="jf-dashboard-stat"
                key={label}
              >
                <span>{icon}</span>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>

            ))}

          </div>

          {project.status === "planning" && (

            <div className="jf-allocation">
              Harvest tracking will become available
              once the project creator starts cultivation.
            </div>

          )}

          {project.status !== "planning" &&
            project.status !== "cultivating" && (

              <div className="jf-allocation">
                Harvest editing is closed.
                You can still view your harvest records.
              </div>

            )}

          <div className="jf-management-summary">

            <div className="jf-dashboard-heading">
              <div>
                <h2>Collective harvest progress</h2>

                <p>
                  Every harvest brings the community
                  closer to its goal.
                </p>
              </div>
            </div>

            <ProgressBar
              value={totalHarvested}
              target={totalTarget}
              label="Community harvest"
            />

            <ProgressBar
              value={totalDelivered}
              target={totalTarget}
              label="Community delivery"
            />

          </div>

          <div className="jf-dashboard-heading">

            <div>

              <span className="jf-eyebrow">
                YOUR CROPS
              </span>

              <h2>Harvest records</h2>

              <p>
                Record the total quantity harvested
                for each crop.
              </p>

            </div>

          </div>

          <div className="jf-workspace-crops">

            {crops.map((crop) => {

              const personal =
                myContributions.find(
                  (item) =>
                    item.crop_name === crop.crop_name
                );

              const committed = Number(
                personal?.committed_kg || 0
              );

              const harvested = Number(
                personal?.harvested_kg || 0
              );

              const delivered = Number(
                personal?.delivered_kg || 0
              );

              const remaining = Math.max(
                0,
                committed - harvested
              );

              const available = Math.max(
                0,
                harvested - delivered
              );

              return (

                <article
                  className="jf-workspace-crop"
                  key={crop.crop_name}
                >

                  <div className="jf-harvest-card-top">

                    <span className="jf-workspace-crop-icon">
                      🧺
                    </span>

                    <span className="jf-harvest-badge">
                      {committed <= 0
                        ? "No commitment"
                        : harvested >= committed
                          ? "Harvest goal reached"
                          : harvested > 0
                            ? "Harvest in progress"
                            : "Awaiting harvest"}
                    </span>

                  </div>

                  <h2>{crop.crop_name}</h2>

                  <div className="jf-project-metrics">

                    <div>
                      <small>My commitment</small>

                      <strong>
                        {formatKg(committed)} kg
                      </strong>
                    </div>

                    <div>
                      <small>Harvested</small>

                      <strong>
                        {formatKg(harvested)} kg
                      </strong>
                    </div>

                    <div>
                      <small>Remaining to goal</small>

                      <strong>
                        {formatKg(remaining)} kg
                      </strong>
                    </div>

                    <div>
                      <small>Available for delivery</small>

                      <strong>
                        {formatKg(available)} kg
                      </strong>
                    </div>

                  </div>

                  <ProgressBar
                    value={harvested}
                    target={committed}
                    label="My harvest progress"
                  />

                  <ProgressBar
                    value={crop.harvested_kg}
                    target={crop.target_kg}
                    label="Collective harvest"
                  />

                  <div className="jf-allocation">
                    Delivery deadline:{" "}
                    {crop.delivery_deadline}
                  </div>

                  {canHarvest && committed > 0 && (

                    <button
                      className="jf-primary jf-explore-button"
                      onClick={() =>
                        setSelectedHarvestCrop(crop)
                      }
                    >
                      {harvested > 0
                        ? "Update Harvest"
                        : "+ Record Harvest"}
                    </button>

                  )}

                  {committed <= 0 && (
                    <p>
                      No farming commitment recorded
                      for this crop.
                    </p>
                  )}

                </article>

              );

            })}

          </div>

        </>
      )}

      {/* ======================================
          MANAGEMENT TAB
      ====================================== */}

      {activeTab === "management" &&
        project.is_creator && (

          <ProjectManagement
            communityId={communityId}
            project={project}
            onSuccess={handleSuccess}
            onDeleted={handleDeleted}
          />

        )}

      {/* DELIVERY TAB */}
      {activeTab === "delivery" && project.is_creator && (
        <DeliveryManagement
          communityId={communityId}
          project={project}
          onSuccess={handleSuccess}
        />
      )}

      {/* FINANCE TAB */}
      {activeTab === "finance" && project.is_participant && (
        <ProjectFinance
          communityId={communityId}
          projectId={projectId}
          onProjectUpdate={handleSuccess}
        />
      )}

      {/* CONTRIBUTION MODAL */}

      {selectedCrop && canContribute && (

        <ContributionModal
          communityId={communityId}
          project={project}
          crop={selectedCrop}
          onClose={() =>
            setSelectedCrop(null)
          }
          onSuccess={handleSuccess}
        />

      )}

      {/* HARVEST MODAL */}

      {selectedHarvestCrop && canHarvest && (

        <HarvestModal
          communityId={communityId}
          project={project}
          crop={selectedHarvestCrop}
          onClose={() =>
            setSelectedHarvestCrop(null)
          }
          onSuccess={handleSuccess}
        />

      )}

    </div>
  );
}
