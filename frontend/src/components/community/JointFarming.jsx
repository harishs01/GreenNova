import {
  useState,
  useEffect,
  useCallback,
} from "react";

import {
  getProjects,
} from "../../services/projectService";

import ProjectCard from "./ProjectCard";
import CreateProjectModal from "./CreateProjectModal";
import ProjectDetails from "./ProjectDetails";

import "../../styles/community/joint-farming.css";

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

const getError = (err) => {
  const detail = err.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(", ");
  }

  return err.message || "Unable to load farming projects.";
};

export default function JointFarming({
  communityId,
  memberCount,
}) {
  const [projects, setProjects] = useState([]);

  const [selectedProject, setSelectedProject] =
    useState(null);

  const [showCreate, setShowCreate] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // ==========================================
  // FETCH FARMING PROJECTS
  // ==========================================

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getProjects(communityId);

      setProjects(
        Array.isArray(data.projects)
          ? data.projects
          : []
      );
    } catch (err) {
      setError(getError(err));
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  // ==========================================
  // CREATE PROJECT SUCCESS
  // ==========================================

  const handleCreateSuccess = async (result) => {
    setShowCreate(false);

    setMessage(
      result?.message ||
        "Project created successfully."
    );

    setFilter("all");
    setSearch("");

    await fetchProjects();
  };

  // ==========================================
  // OPEN PROJECT WORKSPACE
  // ==========================================

  const handleOpenProject = (projectId) => {
    setSelectedProject(projectId);
    setError("");
  };

  const handleBackToProjects = () => {
    setSelectedProject(null);
    fetchProjects();
  };

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  const activeProjects = projects.filter(
    (project) =>
      project.status === "planning" ||
      project.status === "cultivating"
  );

  const totalTarget = activeProjects.reduce(
    (sum, project) =>
      sum +
      (project.crops || []).reduce(
        (total, crop) =>
          total + Number(crop.target_kg || 0),
        0
      ),
    0
  );

  const totalDelivered = projects.reduce(
    (sum, project) =>
      sum +
      (project.crops || []).reduce(
        (total, crop) =>
          total + Number(crop.delivered_kg || 0),
        0
      ),
    0
  );

  // ==========================================
  // SEARCH AND FILTER
  // ==========================================

  const filteredProjects = projects.filter(
    (project) => {
      const query = search.trim().toLowerCase();

      const matchesSearch =
        (project.name || "")
          .toLowerCase()
          .includes(query) ||
        (project.demand_source || "")
          .toLowerCase()
          .includes(query) ||
        (project.crops || []).some((crop) =>
          (crop.crop_name || "")
            .toLowerCase()
            .includes(query)
        );

      const matchesFilter =
        filter === "all" ||
        (filter === "mine" &&
          project.is_creator) ||
        (filter === "participating" &&
          project.is_participant) ||
        project.status === filter;

      return matchesSearch && matchesFilter;
    }
  );

  const filters = [
    {
      id: "all",
      label: "All Projects",
    },
    {
      id: "planning",
      label: "Planning",
    },
    {
      id: "cultivating",
      label: "Cultivating",
    },
    {
      id: "fulfilled",
      label: "Fulfilled",
    },
    {
      id: "mine",
      label: "Created by Me",
    },
    {
      id: "participating",
      label: "Participating",
    },
  ];

  // ==========================================
  // PROJECT DETAILS WORKSPACE
  // ==========================================

  if (selectedProject) {
    return (
      <ProjectDetails
        key={selectedProject}
        communityId={communityId}
        projectId={selectedProject}
        onBack={handleBackToProjects}
      />
    );
  }

  // ==========================================
  // JOINT FARMING DASHBOARD
  // ==========================================

  return (
    <div className="jf-page">

      {/* HERO SECTION */}

      <section className="jf-hero">
        <div>
          <span className="jf-eyebrow">
            COLLECTIVE CULTIVATION
          </span>

          <h1>
            Grow together.
            <br />
            Harvest together.
          </h1>

          <p>
            Individual gardens. Shared goals.
            Collective impact.
          </p>

          <button
            className="jf-hero-button"
            onClick={() => setShowCreate(true)}
          >
            + Create Project
          </button>
        </div>

        <div
          className="jf-hero-art"
          aria-hidden="true"
        >
          🌿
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

      {/* ERROR MESSAGE */}

      {error && (
        <div className="jf-error" role="alert">
          <p>{error}</p>

          <button
            className="jf-secondary"
            onClick={fetchProjects}
          >
            Retry
          </button>
        </div>
      )}

      {/* LOADING STATE */}

      {loading ? (
        <div className="jf-empty">
          <div className="jf-spinner" />

          <h3>
            Loading farming projects...
          </h3>
        </div>
      ) : (
        <>

          {/* DASHBOARD STATISTICS */}

          <div className="jf-dashboard-stats">
            {[
              {
                icon: "🌱",
                label: "Active projects",
                value: activeProjects.length,
              },
              {
                icon: "👥",
                label: "Community growers",
                value: memberCount ?? "—",
              },
              {
                icon: "🪴",
                label: "Active harvest target",
                value: `${formatKg(totalTarget)} kg`,
              },
              {
                icon: "📦",
                label: "Total delivered",
                value: `${formatKg(totalDelivered)} kg`,
              },
            ].map((stat) => (
              <div
                className="jf-dashboard-stat"
                key={stat.label}
              >
                <span>{stat.icon}</span>

                <small>{stat.label}</small>

                <strong>
                  {error ? "—" : stat.value}
                </strong>
              </div>
            ))}
          </div>

          {/* SECTION HEADING */}

          <div className="jf-dashboard-heading">
            <div>
              <span className="jf-eyebrow">
                GROWING AS ONE
              </span>

              <h2>
                Community farming projects
              </h2>

              <p>
                Discover and contribute to shared
                cultivation goals.
              </p>
            </div>

            <button
              className="jf-secondary"
              onClick={fetchProjects}
            >
              ↻ Refresh
            </button>
          </div>

          {/* SEARCH BAR */}

          <input
            className="jf-search"
            type="search"
            placeholder="Search projects, crops or buyers..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />

          {/* PROJECT FILTERS */}

          <div className="jf-filters">
            {filters.map((item) => (
              <button
                key={item.id}
                className={
                  filter === item.id
                    ? "active"
                    : ""
                }
                onClick={() =>
                  setFilter(item.id)
                }
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* EMPTY STATE */}

          {!error &&
            filteredProjects.length === 0 && (
              <div className="jf-empty">

                <span className="jf-empty-icon">
                  🌱
                </span>

                <h2>
                  {projects.length === 0
                    ? "Every harvest begins with a seed."
                    : "No matching projects"}
                </h2>

                <p>
                  {projects.length === 0
                    ? "Create your first joint farming project and start growing together."
                    : "Try changing your search or filters."}
                </p>

                {projects.length === 0 && (
                  <button
                    className="jf-primary"
                    onClick={() =>
                      setShowCreate(true)
                    }
                  >
                    + Create First Project
                  </button>
                )}

              </div>
            )}

          {/* ADAPTIVE PROJECT CARDS */}

          {!error &&
            filteredProjects.length > 0 && (
              <div className="jf-project-grid">

                {filteredProjects.map((project) => (
                  <ProjectCard
                    key={project.project_id}
                    project={project}
                    onOpen={handleOpenProject}
                  />
                ))}

              </div>
            )}

        </>
      )}

      {/* CREATE PROJECT MODAL */}

      {showCreate && (
        <CreateProjectModal
          communityId={communityId}
          memberCount={memberCount}
          onClose={() =>
            setShowCreate(false)
          }
          onSuccess={handleCreateSuccess}
        />
      )}

    </div>
  );
}