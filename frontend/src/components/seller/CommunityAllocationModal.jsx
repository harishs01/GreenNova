import { useEffect, useRef, useState } from "react";
import { Users, X } from "lucide-react";

import {
  getSellerCommunities,
  getCommunityInventory,
  getMemberContributions,
  allocateCommunityHarvest,
  sellerError,
} from "../../services/sellerService";

import {
  getHarvestBalance,
  cropMatches,
  toGrams,
} from "../../services/harvestAllocationUtils";

export default function CommunityAllocationModal({
  plant,
  onClose,
  onSuccess,
}) {
  const balance = getHarvestBalance(plant);

  const [communities, setCommunities] = useState([]);
  const [communityId, setCommunityId] = useState("");
  const [projects, setProjects] = useState([]);
  const [projectKey, setProjectKey] = useState("");
  const [quantity, setQuantity] = useState("");

  const [loading, setLoading] = useState(true);
  const [projectLoading, setProjectLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");

  const dialog = useRef(null);
  const busy = useRef(false);
  const requestId = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();

    return () => element?.close();
  }, []);

  useEffect(() => {
    let cancelled = false;

    getSellerCommunities()
      .then((result) => {
        if (!cancelled) {
          setCommunities(result.communities || []);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(sellerError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!communityId) return;

    let cancelled = false;

    setProjectLoading(true);
    setProjects([]);
    setProjectKey("");
    setError("");

    Promise.all([
      getCommunityInventory(communityId),
      getMemberContributions(communityId),
    ])
      .then(([stock, member]) => {
        if (cancelled) return;

        const eligible = (member.contributions || [])
          .map((item) => {
            const project = (stock.inventory || []).find(
              (entry) =>
                entry.project_id === item.project_id &&
                entry.crop_name === item.crop_name
            );

            return {
              ...item,
              project_status: project?.project_status,
              key: JSON.stringify([
                item.project_id,
                item.crop_name,
              ]),
              remaining_commitment_g: Math.max(
                0,
                item.committed_g - item.harvested_g
              ),
            };
          })
          .filter(
            (item) =>
              item.project_status === "cultivating" &&
              item.remaining_commitment_g > 0 &&
              cropMatches(plant.crop_name, item.crop_name)
          );

        setProjects(eligible);
      })
      .catch((err) => {
        if (!cancelled) setError(sellerError(err));
      })
      .finally(() => {
        if (!cancelled) setProjectLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [communityId, plant.crop_name]);

  const selectedProject = projects.find(
    (item) => item.key === projectKey
  );

  const maximum = Math.min(
    balance.remaining,
    selectedProject?.remaining_commitment_g || 0
  );

  const grams = toGrams(quantity);

  const valid =
    balance.valid &&
    Boolean(communityId && selectedProject) &&
    !projectLoading &&
    grams > 0 &&
    grams <= maximum;

  function resetRequest() {
    requestId.current = null;
    setQuantity("");
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!valid || busy.current) return;

    busy.current = true;
    setSubmitting(true);
    setError("");

    requestId.current ||= crypto.randomUUID();

    try {
      const result = await allocateCommunityHarvest({
        plantId: plant.plant_id,
        communityId,
        projectId: selectedProject.project_id,
        cropName: selectedProject.crop_name,
        quantityGrams: grams,
        requestId: requestId.current,
      });

      onSuccess(result);
    } catch (err) {
      const status = err.response?.status;
      const ambiguous =
        !status || status >= 500 || status === 408;

      setUncertain(ambiguous);

      setError(
        ambiguous
          ? "Result could not be confirmed. Retry the same request."
          : sellerError(err)
      );
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="ss-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current && !uncertain) onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <div className="ss-modal-header">
          <Users size={26} />

          <h2>Contribute to Community</h2>

          <button
            type="button"
            className="ss-icon-button"
            disabled={submitting || uncertain}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={22} />
          </button>
        </div>

        <h3>{plant.crop_name}</h3>

        <p>
          Remaining harvest:{" "}
          <strong>{balance.remaining / 1000} kg</strong>
        </p>

        <label htmlFor="allocation-community">
          Select Community
        </label>

        <select
          id="allocation-community"
          value={communityId}
          disabled={loading || submitting || uncertain}
          onChange={(event) => {
            setCommunityId(event.target.value);
            setProjects([]);
            setProjectKey("");
            resetRequest();
          }}
          required
        >
          <option value="">Choose community</option>

          {communities.map((item) => (
            <option
              key={item.community_id}
              value={item.community_id}
            >
              {item.name}
            </option>
          ))}
        </select>

        {!loading && !communities.length && (
          <p className="ss-muted">
            Join a community before contributing.
          </p>
        )}

        <label htmlFor="allocation-project">
          Joint Farming Project
        </label>

        <select
          id="allocation-project"
          value={projectKey}
          disabled={
            !communityId ||
            projectLoading ||
            submitting ||
            uncertain
          }
          onChange={(event) => {
            setProjectKey(event.target.value);
            resetRequest();
          }}
          required
        >
          <option value="">
            {projectLoading
              ? "Loading projects..."
              : "Choose project"}
          </option>

          {projects.map((item) => (
            <option key={item.key} value={item.key}>
              {item.project_name} - {item.crop_name}
            </option>
          ))}
        </select>

        {communityId &&
          !projectLoading &&
          !projects.length && (
            <p className="ss-muted">
              No matching cultivation project with
              remaining commitment.
            </p>
          )}

        {selectedProject && (
          <div className="ss-allocation-summary">
            <div>
              <span>My commitment</span>
              <strong>
                {selectedProject.committed_g / 1000} kg
              </strong>
            </div>

            <div>
              <span>Maximum contribution</span>
              <strong>{maximum / 1000} kg</strong>
            </div>
          </div>
        )}

        <label htmlFor="community-quantity">
          Contribution quantity (kg)
        </label>

        <input
          id="community-quantity"
          type="number"
          min="0.001"
          max={maximum / 1000}
          step="0.001"
          value={quantity}
          disabled={
            !selectedProject || submitting || uncertain
          }
          onChange={(event) => {
            setQuantity(event.target.value);
            requestId.current = null;
            setError("");
          }}
          required
        />

        <p className="ss-muted">
          Your contribution updates the project harvest.
          Community inventory increases only after
          delivery confirmation.
        </p>

        {error && (
          <div className="ss-error" role="alert">
            {error}
          </div>
        )}

        <button
          className="ss-primary"
          type="submit"
          disabled={!valid || submitting}
        >
          {submitting
            ? "Contributing..."
            : uncertain
              ? "Retry Same Contribution"
              : "Confirm Contribution"}
        </button>
      </form>
    </dialog>
  );
}