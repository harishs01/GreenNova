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

import { createPortal } from "react-dom";
import api from "../../services/api";
import { auth } from "../../config/firebase";
import AddressMap from "../consumer/AddressMap";
import "../../styles/consumer/addresses.css";

async function request(method, url, data, signal) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in again.");
  }

  const token = await user.getIdToken();

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your session has changed.");
  }

  const response = await api.request({
    method,
    url,
    data,
    signal,
    timeout: 20000,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your session has changed.");
  }

  return response.data;
}

const base = "/seller/delivery";
const points = base + "/points";
const searchAddresses = (query, signal) =>
  request("GET", base + "/search?q=" + encodeURIComponent(query.trim()), undefined, signal);
const addAddress = data => request("POST", points, data);
const editAddress = (id, data) => request("PUT", points + "/" + id, data);
const deleteAddress = id => request("DELETE", points + "/" + id);

export default function GrowerAddresses({ batch = false, selectedId, onPick, disabled }) {
  const [book, setBook] = useState(null);
  const [filter, setFilter] = useState("");
  const [radius, setRadius] = useState("10");
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const selected = batch ? selectedId : book?.default_id;
  const addresses = (book?.points || []).map(a => ({ ...a, selected: a.id === selected }));
  const selectedAddress = addresses.find(a => a.selected);
  const visible = addresses.filter(a => [a.label, a.house_number, a.formatted_address, a.landmark]
    .join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    request("GET", points, undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setBook(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  const selectAddress = id => batch ? { id } : request("PATCH", points + "/" + id + "/default");
  const Panel = batch ? "dialog" : "section";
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
    setRadius(String(address?.delivery_radius_km ?? 10));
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
    if (batch) dialog.current.close();
  }

  async function perform(action, closeAfter = true) {
    setBusy(true);
    setError("");

    try {
      const result = await action();
      const updated = await request("GET", points);
      setBook(updated);
      setFilter("");
      if (batch) {
        if (result?.id) onPick(updated.points.find(a => a.id === result.id));
        else if (result?.deleted === selectedId) onPick(null);
      }

      if (closeAfter) {
        setFormOpen(false);
        if (batch) dialog.current.close();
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
    event.stopPropagation();

    if (!place || place.needsPin) {
      setError("Select a suggestion or mark your pickup point on the map.");
      return;
    }

    if (!label.trim() || !(Number(radius) > 0) || !Number.isFinite(Number(radius))) {
      setError("Enter an address name and a positive delivery radius.");
      return;
    }

    const payload = {
      label: label.trim(),
      delivery_radius_km: Number(radius),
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

  if (failed) return <button type="button" className="ss-secondary" onClick={() => setAttempt(n => n + 1)}>Retry loading pickup addresses</button>;
  if (!book) return <p role="status">Loading pickup addresses…</p>;

  const panel = (
      <Panel
        style={batch ? undefined : { width: "100%", maxHeight: "none", margin: 0 }}
        onSubmit={e => e.stopPropagation()}
        ref={dialog}
        className="ga-dialog"
        aria-label="Manage pickup addresses"
        onCancel={(event) => {
          event.stopPropagation();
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
              : "Select pickup address"}
          </h2>

          {(batch || formOpen) && <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Close"
          >
            <X size={22} />
          </button>}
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

            {!batch && <>
              <p>Choose a default pickup address. Existing batches keep their own pickup points.</p>
              <label><input type="checkbox" checked={book.active} disabled={busy}
                onChange={e => perform(() => request("PATCH", base + "/availability?active=" + !book.active), false)}/>
                Offer delivery for individual listings</label>
            </>}
            <h4>Saved addresses ({addresses.length})</h4>
            {addresses.length > 1 && <input type="search" className="ga-input" placeholder="Find a saved address"
              aria-label="Find a saved address" value={filter} onChange={e => setFilter(e.target.value)}/>}
            {!!addresses.length && !visible.length && <p>No saved addresses match.</p>}

            {!addresses.length && (
              <p>No saved addresses yet.</p>
            )}

            {visible.map((address) => (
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
                    <strong>{address.label}{address.id === book.default_id ? " · Default" : ""}</strong>

                    <small>
                      {address.house_number ? address.house_number + ", " : ""}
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
                placeholder="House, farm or plot number (optional)"
                aria-label="House or flat number"
                value={house}
                maxLength={100}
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

              {!batch && <label>Suggested delivery radius (km)
                <input className="ga-input" type="number" step="any" min="0" required
                  value={radius} onChange={e => setRadius(e.target.value)}/>
              </label>}
              <h4>Save as</h4>

              <div className="ga-labels">
                {["Home", "Farm", "Garden", "Other"].map(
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
                {busy ? "Saving..." : batch ? "Save and use for this batch" : "Save address"}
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
      </Panel>
  );
  if (!batch) return panel;
  return <>
    <button type="button" className="ga-trigger" disabled={disabled || busy}
      onClick={() => { setFilter(""); setError(""); dialog.current.showModal(); }}>
      <MapPin size={20}/>
      <span><small>Pickup address</small>
        <strong>{selectedAddress ? selectedAddress.label + " · " + [selectedAddress.house_number, selectedAddress.formatted_address].filter(Boolean).join(", ") : "Select or add pickup address"}</strong>
      </span>
      <ChevronDown size={18}/>
    </button>
    {createPortal(panel, document.body)}
  </>;
}

