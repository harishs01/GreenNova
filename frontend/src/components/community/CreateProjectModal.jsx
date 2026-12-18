import { useState } from "react";
import { createProject } from "../../services/projectService";
import "../../styles/community/joint-farming.css";

const emptyCrop = () => ({
  crop_name: "",
  target_kg: "",
  expected_price_per_kg: "",
  delivery_deadline: "",
});

const todayIST = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export default function CreateProjectModal({
  communityId,
  memberCount,
  onClose,
  onSuccess,
}) {
  const [form, setForm] = useState({
    name: "",
    description: "",
    demand_source: "",
    contribution_deadline: "",
  });

  const [crops, setCrops] = useState([emptyCrop()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const updateForm = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const updateCrop = (index, field, value) => {
    setCrops((prev) =>
      prev.map((crop, i) =>
        i === index
          ? { ...crop, [field]: value }
          : crop
      )
    );
  };

  const addCrop = () => {
    if (crops.length < 20) {
      setCrops((prev) => [...prev, emptyCrop()]);
    }
  };

  const removeCrop = (index) => {
    if (crops.length > 1) {
      setCrops((prev) =>
        prev.filter((_, i) => i !== index)
      );
    }
  };

  const totalTarget = crops.reduce(
    (sum, crop) => sum + Number(crop.target_kg || 0),
    0
  );

  const expectedRevenue = crops.reduce(
    (sum, crop) =>
      sum +
      Number(crop.target_kg || 0) *
        Number(crop.expected_price_per_kg || 0),
    0
  );

  const formatMoney = (value) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(value);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setError("");

    if (form.name.trim().length < 3) {
      setError("Enter a valid project name.");
      return;
    }

    if (form.demand_source.trim().length < 2) {
      setError("Enter a valid demand source.");
      return;
    }

    if (form.contribution_deadline < todayIST()) {
      setError("Contribution deadline cannot be in the past.");
      return;
    }

    const cropNames = crops.map((crop) =>
      crop.crop_name.trim().toLowerCase()
    );

    if (new Set(cropNames).size !== cropNames.length) {
      setError("Duplicate crop names are not allowed.");
      return;
    }

    for (const crop of crops) {
      if (crop.crop_name.trim().length < 2) {
        setError("Enter a valid crop name.");
        return;
      }

      const target = Number(crop.target_kg);
      const price = Number(crop.expected_price_per_kg);

      if (!Number.isFinite(target) || target < 0.001 || target > 100000) {
        setError("Enter a valid crop target.");
        return;
      }

      if (!Number.isFinite(price) || price < 0.01 || price > 100000) {
        setError("Enter a valid expected price.");
        return;
      }

      if (
        crop.delivery_deadline <=
        form.contribution_deadline
      ) {
        setError(
          "Delivery deadline must follow the contribution deadline."
        );
        return;
      }
    }

    try {
      setLoading(true);

      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        demand_source: form.demand_source.trim(),
        contribution_deadline:
          form.contribution_deadline,

        crops: crops.map((crop) => ({
          crop_name: crop.crop_name.trim(),
          target_kg: Number(crop.target_kg),
          expected_price_per_kg: Number(
            crop.expected_price_per_kg
          ),
          delivery_deadline: crop.delivery_deadline,
        })),
      };

      const result = await createProject(
        communityId,
        payload
      );

      onSuccess?.(result);
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
          ? detail.map((item) => item.msg).join(", ")
          : "Unable to create project. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="jf-modal-overlay">
      <div
        className="jf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="jf-create-title"
      >
        <div className="jf-modal-header">
          <div>
            <span className="jf-eyebrow">
              COLLECTIVE CULTIVATION
            </span>

            <h2 id="jf-create-title">
              Create a farming project
            </h2>

            <p>
              Individual gardens. One collective goal.
            </p>
          </div>

          <button
            type="button"
            className="jf-close"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <fieldset disabled={loading} className="jf-fieldset">
            <div className="jf-form-section">
              <h3>Project information</h3>

              <label>
                Project name
                <input
                  name="name"
                  value={form.name}
                  onChange={updateForm}
                  placeholder="Community Tomato Project"
                  minLength={3}
                  maxLength={100}
                  required
                />
              </label>

              <label>
                Description
                <textarea
                  name="description"
                  value={form.description}
                  onChange={updateForm}
                  placeholder="Describe your collective farming goal..."
                  maxLength={500}
                  rows={3}
                />
              </label>

              <label>
                Demand source / Buyer
                <input
                  name="demand_source"
                  value={form.demand_source}
                  onChange={updateForm}
                  placeholder="Local restaurant or vegetable market"
                  minLength={2}
                  maxLength={150}
                  required
                />
              </label>

              <label>
                Contribution deadline
                <input
                  type="date"
                  name="contribution_deadline"
                  value={form.contribution_deadline}
                  onChange={updateForm}
                  min={todayIST()}
                  required
                />
              </label>
            </div>

            <div className="jf-form-section">
              <div className="jf-section-top">
                <div>
                  <h3>Crop requirements</h3>
                  <p>
                    Define the crops your community will grow.
                  </p>
                </div>

                <button
                  type="button"
                  className="jf-secondary"
                  onClick={addCrop}
                  disabled={crops.length >= 20}
                >
                  + Add Crop
                </button>
              </div>

              {crops.map((crop, index) => (
                <div
                  className="jf-crop-form"
                  key={index}
                >
                  <div className="jf-section-top">
                    <h4>🌱 Crop {index + 1}</h4>

                    {crops.length > 1 && (
                      <button
                        type="button"
                        className="jf-remove"
                        onClick={() => removeCrop(index)}
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <label>
                    Crop name
                    <input
                      value={crop.crop_name}
                      onChange={(e) =>
                        updateCrop(
                          index,
                          "crop_name",
                          e.target.value
                        )
                      }
                      placeholder="Tomato"
                      minLength={2}
                      maxLength={100}
                      required
                    />
                  </label>

                  <div className="jf-form-grid">
                    <label>
                      Target quantity (kg)
                      <input
                        type="number"
                        min="0.001"
                        max="100000"
                        step="0.001"
                        value={crop.target_kg}
                        onChange={(e) =>
                          updateCrop(
                            index,
                            "target_kg",
                            e.target.value
                          )
                        }
                        placeholder="60"
                        required
                      />
                    </label>

                    <label>
                      Expected price (₹/kg)
                      <input
                        type="number"
                        min="0.01"
                        max="100000"
                        step="0.01"
                        value={crop.expected_price_per_kg}
                        onChange={(e) =>
                          updateCrop(
                            index,
                            "expected_price_per_kg",
                            e.target.value
                          )
                        }
                        placeholder="50"
                        required
                      />
                    </label>
                  </div>

                  <label>
                    Delivery deadline
                    <input
                      type="date"
                      min={
                        form.contribution_deadline ||
                        todayIST()
                      }
                      value={crop.delivery_deadline}
                      onChange={(e) =>
                        updateCrop(
                          index,
                          "delivery_deadline",
                          e.target.value
                        )
                      }
                      required
                    />
                  </label>

                  {memberCount > 0 &&
                    Number(crop.target_kg) > 0 && (
                      <div className="jf-allocation">
                        Estimated Round 1 limit per grower:{" "}
                        <strong>
                          {Math.floor(
                            (Number(crop.target_kg) * 1000) /
                              memberCount
                          ) / 1000}{" "}
                          kg
                        </strong>
                      </div>
                    )}
                </div>
              ))}
            </div>

            <div className="jf-summary">
              <span className="jf-eyebrow">
                PROJECT ESTIMATION
              </span>

              <div className="jf-summary-grid">
                <div>
                  <small>Participating growers</small>
                  <strong>{memberCount ?? "—"}</strong>
                </div>

                <div>
                  <small>Crop varieties</small>
                  <strong>{crops.length}</strong>
                </div>

                <div>
                  <small>Total target</small>
                  <strong>
                    {Number(totalTarget.toFixed(3))} kg
                  </strong>
                </div>

                <div>
                  <small>Expected revenue</small>
                  <strong>
                    {formatMoney(expectedRevenue)}
                  </strong>
                </div>
              </div>

              <p>
                All existing community members will be
                automatically included in this project.
              </p>
            </div>

            {error && (
              <div className="jf-error" role="alert">
                {error}
              </div>
            )}

            <div className="jf-modal-actions">
              <button
                type="button"
                className="jf-secondary"
                onClick={onClose}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="jf-primary"
              >
                {loading
                  ? "Creating project..."
                  : "Create Project"}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
}