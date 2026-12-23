import { useState, useEffect, useRef } from "react";

import {
  MapPin,
  Home,
  Briefcase,
  Plus,
  ChevronDown,
  X,
  Check,
} from "lucide-react";

import {
  searchAddresses,
  addAddress,
  editAddress,
  deleteAddress,
  selectAddress,
} from "../../services/addressService";

import AddressMap from "./AddressMap";

import "../../styles/consumer/addresses.css";

export default function AddressSelector({
  addresses,
  selectedAddress,
  onRefresh,
}) {
  const dialog = useRef(null);

  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);

  const [center, setCenter] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [place, setPlace] = useState(null);
  const [label, setLabel] = useState("Home");
  const [house, setHouse] = useState("");
  const [landmark, setLandmark] = useState("");

  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!formOpen || query.trim().length < 3 || place) {
      setResults([]);
      setSearching(false);
      return;
    }

    setCompleted(false);
    setCenter(null);
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setSearching(true);

      try {
        const data = await searchAddresses(
          query,
          controller.signal
        );

        if (!controller.signal.aborted) {
          setResults(data.results || []);
          setCenter(data.center || data.results?.[0] || null);
          setCompleted(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setError("Unable to search addresses.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, place, formOpen]);

  function openForm(address = null) {
    setCenter(null);
    setCompleted(false);
    setEditingId(address?.id || null);
    setLabel(address?.label || "Home");
    setHouse(address?.house_number || "");
    setLandmark(address?.landmark || "");
    setQuery(address?.formatted_address || "");
    setPlace(address);
    setResults([]);
    setError("");
    setFormOpen(true);
  }

  function close() {
    if (busy) return;

    setFormOpen(false);
    setError("");
    dialog.current.close();
  }

  async function perform(action, closeAfter = true) {
    setBusy(true);
    setError("");

    try {
      await action();
      await onRefresh();

      if (closeAfter) {
        setFormOpen(false);
        dialog.current.close();
      }
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : "Unable to update addresses. Please refresh and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();

    if (!place || place.needsPin) {
      setError("Select a suggestion or mark your delivery point on the map.");
      return;
    }

    if (!house.trim() || !label.trim()) {
      setError("Enter your house number and address label.");
      return;
    }

    const payload = {
      label: label.trim(),
      house_number: house.trim(),
      landmark: landmark.trim(),
      formatted_address: place.formatted_address,
      latitude: place.latitude,
      longitude: place.longitude,
    };

    perform(() =>
      editingId
        ? editAddress(editingId, payload)
        : addAddress(payload)
    );
  }

  return (
    <>
      <button
        type="button"
        className="ga-trigger"
        onClick={() => dialog.current.showModal()}
      >
        <MapPin size={22} />

        <span>
          <small>Deliver to</small>

          <strong>
            {selectedAddress
              ? `${selectedAddress.label} · ${selectedAddress.formatted_address}`
              : "Select delivery address"}
          </strong>
        </span>

        <ChevronDown size={18} />
      </button>

      <dialog
        ref={dialog}
        className="ga-dialog"
        aria-label="Manage delivery addresses"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="ga-header">
          <h2>
            {formOpen
              ? editingId
                ? "Edit address"
                : "Add new address"
              : "Select delivery address"}
          </h2>

          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Close"
          >
            <X size={22} />
          </button>
        </div>

        {error && (
          <p className="ga-error" role="alert">
            {error}
          </p>
        )}

        {!formOpen ? (
          <>
            <button
              className="ga-add"
              onClick={() => openForm()}
              disabled={busy}
            >
              <Plus size={20} />
              Add new address
            </button>

            <h4>Saved addresses</h4>

            {!addresses.length && (
              <p>No saved addresses yet.</p>
            )}

            {addresses.map((address) => (
              <div
                key={address.id}
                className={
                  address.selected
                    ? "ga-card ga-selected"
                    : "ga-card"
                }
              >
                <button
                  className="ga-address"
                  disabled={busy}
                  onClick={() =>
                    perform(() => selectAddress(address.id))
                  }
                >
                  {address.label === "Home" ? (
                    <Home size={21} />
                  ) : address.label === "Work" ? (
                    <Briefcase size={21} />
                  ) : (
                    <MapPin size={21} />
                  )}

                  <span>
                    <strong>{address.label}</strong>

                    <small>
                      {address.house_number},{" "}
                      {address.formatted_address}
                    </small>

                    {address.landmark && (
                      <small>{address.landmark}</small>
                    )}
                  </span>

                  {address.selected && <Check size={20} />}
                </button>

                <div className="ga-actions">
                  <button
                    disabled={busy}
                    onClick={() => openForm(address)}
                  >
                    Edit
                  </button>

                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete ${address.label} address?`
                        )
                      ) {
                        perform(
                          () => deleteAddress(address.id),
                          false
                        );
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </>
        ) : (
          <form onSubmit={save}>
            <fieldset disabled={busy}>
              <input
                className="ga-input"
                placeholder="Search street, area or apartment"
                aria-label="Search address"
                value={query}
                maxLength={200}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPlace(null);
                  setCenter(null);
                  setCompleted(false);
                  setResults([]);
                  setError("");
                }}
              />

              {searching && <p>Searching addresses...</p>}

              {!place && completed && !results.length && (
                <p role="status">No matching suggestion. Check your PIN or choose the point yourself.</p>
              )}
              {!place && query.trim().length >= 3 && (
                <button type="button" className="ga-add" onClick={() => {
                  setError("");
                  setResults([]);
                  setPlace({
                    formatted_address: query.trim(),
                    latitude: center?.latitude ?? 22.5,
                    longitude: center?.longitude ?? 79,
                    zoom: center ? 14 : 5,
                    needsPin: true,
                  });
                }}>Keep my typed address and choose on map</button>
              )}
              {place?.needsPin && <p role="status">Zoom in and click your entrance. Check that the pin matches your typed address.</p>}
              {results.map((item, index) => (
                <button
                  key={item.place_id || index}
                  type="button"
                  className="ga-result"
                  onClick={() => {
                    setPlace(item);
                    setQuery(item.formatted_address);
                    setResults([]);
                    setError("");
                  }}
                >
                  <MapPin size={18} />
                  {item.formatted_address}
                </button>
              ))}

              <small>
                Powered by{" "}
                <a href="https://www.geoapify.com/">
                  Geoapify
                </a>
              </small>

              {place && (
                <AddressMap
                  needsPin={Boolean(place.needsPin)}
                  initialZoom={place.zoom}
                  latitude={place.latitude}
                  longitude={place.longitude}
                  onChange={(coordinates) =>
                    setPlace((previous) => ({
                      ...previous,
                      ...coordinates,
                      needsPin: false,
                    }))
                  }
                />
              )}

              <input
                className="ga-input"
                placeholder="House / Flat / Floor number"
                aria-label="House or flat number"
                value={house}
                maxLength={100}
                required
                onChange={(event) =>
                  setHouse(event.target.value)
                }
              />

              <input
                className="ga-input"
                placeholder="Landmark (optional)"
                aria-label="Landmark"
                value={landmark}
                maxLength={200}
                onChange={(event) =>
                  setLandmark(event.target.value)
                }
              />

              <h4>Save as</h4>

              <div className="ga-labels">
                {["Home", "Work", "Hostel", "Other"].map(
                  (name) => (
                    <button
                      type="button"
                      key={name}
                      className={label === name ? "active" : ""}
                      onClick={() => setLabel(name)}
                    >
                      {name}
                    </button>
                  )
                )}
              </div>

              <input
                className="ga-input"
                aria-label="Address nickname"
                placeholder="Address nickname"
                value={label}
                maxLength={40}
                required
                onChange={(event) =>
                  setLabel(event.target.value)
                }
              />

              <button
                className="ga-save"
                type="submit"
                disabled={!place || place.needsPin || busy}
              >
                {busy ? "Saving..." : "Save and deliver here"}
              </button>

              <button
                type="button"
                className="ga-back"
                onClick={() => {
                  setFormOpen(false);
                  setError("");
                }}
              >
                Back to saved addresses
              </button>
            </fieldset>
          </form>
        )}
      </dialog>
    </>
  );
}
