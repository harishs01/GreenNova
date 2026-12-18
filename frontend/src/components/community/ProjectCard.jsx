const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

export default function ProjectCard({
  project,
  onOpen,
}) {
  const crops = project.crops || [];

  const target = crops.reduce(
    (sum, crop) => sum + Number(crop.target_kg || 0),
    0
  );

  const committed = crops.reduce(
    (sum, crop) => sum + Number(crop.committed_kg || 0),
    0
  );

  const harvested = crops.reduce(
    (sum, crop) => sum + Number(crop.harvested_kg || 0),
    0
  );

  const delivered = crops.reduce(
    (sum, crop) => sum + Number(crop.delivered_kg || 0),
    0
  );

  const progress =
    target > 0
      ? Math.min(100, (committed / target) * 100)
      : 0;

  const statusLabel =
    project.status === "planning"
      ? `Round ${project.contribution_round || 1}`
      : project.status === "cultivating"
      ? "Cultivating"
      : project.status === "fulfilled"
      ? "Fulfilled"
      : project.status;

  return (
    <article className="jf-project-card">
      <div className="jf-project-cover">
        <span className="jf-cover-icon">🌱</span>

        <span
          className={`jf-status jf-status-${project.status}`}
        >
          {statusLabel}
        </span>

        <span className="jf-cover-caption">
          COLLECTIVE CULTIVATION
        </span>
      </div>

      <div className="jf-project-body">
        <div className="jf-project-tags">
          {project.is_creator && (
            <span className="jf-tag">
              Project Creator
            </span>
          )}

          {project.is_participant && (
            <span className="jf-tag">
              Participating
            </span>
          )}
        </div>

        <h2>{project.name}</h2>

        <p className="jf-project-description">
          {project.description ||
            "Growing together towards a shared goal."}
        </p>

        <div className="jf-crop-tags">
          {crops.map((crop) => (
            <span key={crop.crop_name}>
              🌿 {crop.crop_name}
            </span>
          ))}
        </div>

        <div className="jf-project-metrics">
          <div>
            <small>Target harvest</small>
            <strong>{formatKg(target)} kg</strong>
          </div>

          <div>
            <small>Growers</small>
            <strong>{project.participant_count}</strong>
          </div>

          <div>
            <small>Harvested</small>
            <strong>{formatKg(harvested)} kg</strong>
          </div>

          <div>
            <small>Delivered</small>
            <strong>{formatKg(delivered)} kg</strong>
          </div>
        </div>

        <div className="jf-progress-section">
          <div className="jf-progress-heading">
            <span>Contribution progress</span>
            <strong>{Math.round(progress)}%</strong>
          </div>

          <div
            className="jf-progress-track"
            role="progressbar"
            aria-label="Contribution progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          >
            <div
              className="jf-progress-fill"
              style={{ width: `${progress}%` }}
            />
          </div>

          <small>
            {formatKg(committed)} / {formatKg(target)} kg
            committed
          </small>
        </div>

        <div className="jf-project-info">
          <span>
            🏪 Buyer: {project.demand_source}
          </span>

          <span>
            📅 Contribution deadline:{" "}
            {project.contribution_deadline}
          </span>

          <span>
            👤 Created by:{" "}
            {project.creator_name || "Community grower"}
          </span>
        </div>

        <button
          className="jf-primary jf-explore-button"
          onClick={() => onOpen(project.project_id)}
        >
          Explore Project ↗
        </button>
      </div>
    </article>
  );
}