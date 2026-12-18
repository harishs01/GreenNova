
import { useState } from "react";
import { Sparkles } from "lucide-react";
import ImageUpload from "./ImageUpload";
import LocationSelector from "../LocationSelector";

export default function FarmingForm({ onSubmit, loading }) {

  const [form, setForm] = useState({
    image: null,
    garden_name: "",
    garden_type: "Balcony",
    length_ft: "",
    width_ft: "",
    sunlight_hrs: 6,
    location_id: "",
    budget_inr: "",
    water_availability: "Medium",
    experience: "Beginner",
  });

  const [error, setError] = useState("");

  function update(name, value) {
    setForm(previous => ({
      ...previous,
      [name]: value,
    }));
  }

  function handleSubmit(e) {

    e.preventDefault();

    if (loading) return;

    if (!form.image) {
      setError("Please upload your growing space image.");
      return;
    }

    if (!form.garden_name.trim()) {
      setError("Please enter your garden name.");
      return;
    }

    if (!form.location_id.trim()) {
      setError("Please select your garden state and city.");
      return;
    }

    setError("");

    onSubmit({
      ...form,
      garden_name: form.garden_name.trim(),
      location_id: form.location_id.trim()
    });
  }

  return (
    <section className="gn-panel">

      <p className="gn-eyebrow">
        INTELLIGENT GARDEN PLANNING
      </p>

      <h2>Tell us about your space.</h2>

      <p className="gn-muted">
        Create a personalized farming plan for your garden.
      </p>

      <form
        className="gn-farming-form"
        onSubmit={handleSubmit}
      >

        <div className="gn-form-grid">

          <label>
            Garden Name

            <input
              type="text"
              placeholder="My Home Balcony"
              value={form.garden_name}
              onChange={e =>
                update("garden_name", e.target.value)
              }
              maxLength={100}
              required
            />
          </label>

          <label>
            Garden Type

            <select
              value={form.garden_type}
              onChange={e =>
                update("garden_type", e.target.value)
              }
            >
              <option>Balcony</option>
              <option>Terrace</option>
              <option>Backyard</option>
              <option>Other</option>
            </select>

          </label>

        </div>

        <ImageUpload
          image={form.image}
          onChange={file => update("image", file)}
        />

        <div className="gn-form-grid">

          <label>
            Length (feet)

            <input
              type="number"
              min="0.1"
              step="any"
              placeholder="10"
              value={form.length_ft}
              onChange={e =>
                update("length_ft", e.target.value)
              }
              required
            />
          </label>

          <label>
            Width (feet)

            <input
              type="number"
              min="0.1"
              step="any"
              placeholder="10"
              value={form.width_ft}
              onChange={e =>
                update("width_ft", e.target.value)
              }
              required
            />
          </label>

        </div>

        <div className="gn-area-preview">

          Total area:{" "}

          <strong>
            {(
              Number(form.length_ft) *
              Number(form.width_ft)
            ).toFixed(1)} sq.ft
          </strong>

        </div>

        <label>

          Daily sunlight: {form.sunlight_hrs} hours

          <input
            type="range"
            min="0"
            max="14"
            step="0.5"
            value={form.sunlight_hrs}
            onChange={e =>
              update("sunlight_hrs", e.target.value)
            }
          />

        </label>


        {/* ======================================
            GARDEN LOCATION SELECTOR
        ====================================== */}

        <LocationSelector
          value={form.location_id}
          onChange={locationId =>
            update("location_id", locationId)
          }
          disabled={loading}
        />


        {/* ======================================
            FARMING REQUIREMENTS
        ====================================== */}

        <div className="gn-form-grid">

          <label>
            Available budget (₹)

            <input
              type="number"
              min="1"
              placeholder="10000"
              value={form.budget_inr}
              onChange={e =>
                update("budget_inr", e.target.value)
              }
              required
            />

          </label>

          <label>
            Water availability

            <select
              value={form.water_availability}
              onChange={e =>
                update("water_availability", e.target.value)
              }
            >
              <option>Low</option>
              <option>Medium</option>
              <option>High</option>
            </select>

          </label>

          <label>
            Farming experience

            <select
              value={form.experience}
              onChange={e =>
                update("experience", e.target.value)
              }
            >
              <option>Beginner</option>
              <option>Experienced</option>
            </select>

          </label>

        </div>

        {error && (
          <p className="gn-error">{error}</p>
        )}

        <button
          type="submit"
          className="gn-primary-btn"
          disabled={loading}
        >
          <Sparkles size={19} />

          {loading
            ? "Analyzing..."
            : "Generate My Farming Plan"}

        </button>

      </form>

    </section>
  );
}
