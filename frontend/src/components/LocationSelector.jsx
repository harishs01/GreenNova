
import { useState, useEffect } from "react";

import {
  MapPin,
  Search,
  Loader2,
  X,
  CheckCircle2
} from "lucide-react";

import {
  searchLocations,
  getLocationById
} from "../services/locationService";

import "./LocationSelector.css";


export default function LocationSelector({
  value = "",
  onChange,
  disabled = false
}) {

  const [query, setQuery] = useState("");

  const [locations, setLocations] = useState([]);

  const [selectedLocation, setSelectedLocation] =
    useState(null);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [searched, setSearched] = useState(false);


  // ==========================================
  // RESTORE SELECTED LOCATION
  // ==========================================

  useEffect(() => {

    let cancelled = false;

    if (!value) {
      setSelectedLocation(null);
      return;
    }

    if (selectedLocation?.location_id === value) {
      return;
    }

    async function restoreLocation() {

      try {

        const location = await getLocationById(value);

        if (!cancelled) {
          setSelectedLocation(location);
          setQuery(location.city);
        }

      } catch (err) {

        if (!cancelled) {
          setError("Unable to restore selected location.");
          onChange("");
        }

      }

    }

    restoreLocation();

    return () => {
      cancelled = true;
    };

  }, [value, selectedLocation?.location_id, onChange]);


  // ==========================================
  // SEARCH LOCATIONS WITH DEBOUNCING
  // ==========================================

  useEffect(() => {

    if (selectedLocation || disabled) {
      setLoading(false);
      return;
    }

    const searchQuery = query.trim();

    if (searchQuery.length < 2) {

      setLocations([]);
      setLoading(false);
      setSearched(false);

      return;

    }

    const controller = new AbortController();

    let cancelled = false;

    setLoading(true);
    setError("");
    setSearched(false);
    setLocations([]);

    const timer = setTimeout(async () => {

      try {

        const results = await searchLocations(
          searchQuery,
          "",
          10,
          controller.signal
        );

        if (!cancelled) {

          setLocations(results);

          setSearched(true);

        }

      } catch (err) {

        if (cancelled || controller.signal.aborted) {
          return;
        }

        console.error("Location search failed:", err);

        setError(
          "Unable to search locations. Please try again."
        );

      } finally {

        if (!cancelled) {
          setLoading(false);
        }

      }

    }, 500);


    // Cancel outdated searches

    return () => {

      cancelled = true;

      clearTimeout(timer);

      controller.abort();

    };

  }, [query, selectedLocation, disabled]);


  // ==========================================
  // HANDLE SEARCH INPUT
  // ==========================================

  function handleSearchChange(event) {

    setQuery(event.target.value);

    setLocations([]);

    setError("");

    setSearched(false);

    if (selectedLocation || value) {

      setSelectedLocation(null);

      onChange("");

    }

  }


  // ==========================================
  // SELECT A LOCATION
  // ==========================================

  function handleSelect(location) {

    setSelectedLocation(location);

    setQuery(location.city);

    setLocations([]);

    setError("");

    setLoading(false);

    setSearched(false);

    // Send unique Open-Meteo ID to FarmingForm

    onChange(location.location_id);

  }


  // ==========================================
  // CLEAR SELECTED LOCATION
  // ==========================================

  function handleClear() {

    setQuery("");

    setSelectedLocation(null);

    setLocations([]);

    setError("");

    setSearched(false);

    setLoading(false);

    onChange("");

  }


  // ==========================================
  // FORMAT LOCATION ADDRESS
  // ==========================================

  function formatAddress(location) {

    return [
      location.district,
      location.state,
      location.country
    ]
      .filter(Boolean)
      .join(", ");

  }


  // ==========================================
  // LOCATION SELECTOR UI
  // ==========================================

  return (

    <div className="gn-location-selector">

      <div className="gn-location-heading">

        <MapPin size={19} />

        <h3>Garden Location *</h3>

      </div>


      <div className="gn-location-search">

        <Search size={19} />

        <input

          type="text"

          placeholder="Search your city..."

          aria-label="Search garden location"

          value={query}

          onChange={handleSearchChange}

          onKeyDown={event => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}

          disabled={disabled}

          autoComplete="off"

          maxLength={100}

        />


        {loading && (

          <Loader2
            size={19}
            className="gn-location-spinner"
          />

        )}


        {query && !loading && (

          <button

            type="button"

            className="gn-location-clear"

            aria-label="Clear location"

            onClick={handleClear}

            disabled={disabled}

          >

            <X size={18} />

          </button>

        )}

      </div>


      {/* SEARCH RESULTS */}

      {!selectedLocation && locations.length > 0 && (

        <div className="gn-location-results">

          {locations.map(location => (

            <button

              key={location.location_id}

              type="button"

              className="gn-location-result"

              onClick={() => handleSelect(location)}

              disabled={disabled}

            >

              <MapPin size={18} />

              <div>

                <strong>{location.city}</strong>

                <span>
                  {formatAddress(location)}
                </span>

              </div>

            </button>

          ))}

        </div>

      )}


      {/* NO MATCHING LOCATIONS */}

      {!loading &&
        !selectedLocation &&
        searched &&
        locations.length === 0 &&
        !error && (

          <p className="gn-location-empty">

            No matching locations found.
            Try another city name.

          </p>

      )}


      {/* ERROR MESSAGE */}

      {error && (

        <p className="gn-location-error" role="alert">

          {error}

        </p>

      )}


      {/* SELECTED LOCATION DETAILS */}

      {selectedLocation && (

        <div className="gn-location-selected">

          <div className="gn-location-confirmation">

            <CheckCircle2 size={20} />

            <strong>Location selected</strong>

          </div>

          <div className="gn-location-address">

            <strong>
              {selectedLocation.city}
            </strong>

            <span>
              {formatAddress(selectedLocation)}
            </span>

          </div>

          <div className="gn-location-details">

            <div>

              <span>Latitude</span>

              <strong>
                {selectedLocation.latitude.toFixed(4)}
              </strong>

            </div>

            <div>

              <span>Longitude</span>

              <strong>
                {selectedLocation.longitude.toFixed(4)}
              </strong>

            </div>

          </div>

          {selectedLocation.timezone && (

            <p className="gn-location-timezone">

              Timezone: {selectedLocation.timezone}

            </p>

          )}

        </div>

      )}


      <p className="gn-location-help">

        Search and select your garden location
        for local weather forecasts, crop
        recommendations and irrigation alerts.

      </p>

      <p className="gn-location-source">

        Powered by Open-Meteo · GeoNames

      </p>

    </div>

  );

}
