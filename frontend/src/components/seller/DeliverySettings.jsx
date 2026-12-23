import { useEffect, useState } from "react";
import api from "../../services/api";
import { auth } from "../../config/firebase";
import { getPickupPoints } from "../../services/sellerService";
import AddressMap from "../consumer/AddressMap";

async function request(uid, options) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("Sign in again.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error("Account changed.");
  const response = await api.request({
    timeout: 20000, headers: { Authorization: "Bearer " + token }, ...options,
  });
  return response.data;
}

const input = { padding: 10, border: "1px solid #a8bdaf", borderRadius: 8, background: "white", color: "#173d29" };
const button = { ...input, cursor: "pointer" };
const url = "/seller/delivery";
const message = err => typeof err.response?.data?.detail === "string"
  ? err.response.data.detail : "Could not reach delivery settings. Please retry.";

export default function DeliverySettings({ uid, communityId }) {
  const [status, setStatus] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [center, setCenter] = useState(null);
  const [saved, setSaved] = useState(null);
  const [points, setPoints] = useState([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (communityId) return;
    let live = true;
    getPickupPoints().then(data => { if (live) setPoints(data.points); })
      .catch(() => { if (live) setPoints(null); });
    return () => { live = false; };
  }, [uid, communityId, version]);
  const [place, setPlace] = useState(null);
  const [query, setQuery] = useState("");
  const [radius, setRadius] = useState("10");
  const [active, setActive] = useState(true);
  const [matches, setMatches] = useState([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = communityId ? url + "?community_id=" + encodeURIComponent(communityId) : url;

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    request(uid, { url: endpoint, signal: controller.signal }).then(({ location }) => {
      if (controller.signal.aborted) return;
      setPlace(location);
      setSaved(location);
      setQuery(location?.formatted_address || "");
      setRadius(String(location?.delivery_radius_km ?? 10));
      setActive(location?.active ?? true);
      setNote(location ? "" : "Set a pickup point so nearby customers can see your listings.");
      setStatus("ready");
    }).catch(err => {
      if (controller.signal.aborted) return;
      setNote(message(err));
      setStatus(err.response?.status === 403 ? "restricted" : "error");
    });
    return () => controller.abort();
  }, [uid, endpoint, retry]);

  async function search(event) {
    event.preventDefault();
    setBusy(true);
    setNote("");
    setMatches([]);
    try {
      const { results, center: area } = await request(uid, { url: url + "/search", params: { q: query.trim() } });
      setMatches(results);
      setCenter(area || results[0] || null);
      if (!results.length) setNote("Try a nearby street, landmark or postcode.");
    } catch (err) { setNote(message(err)); }
    finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    setNote("");
    try {
      await request(uid, { method: "PUT", url: endpoint, data: {
        formatted_address: place.formatted_address, latitude: place.latitude,
        longitude: place.longitude, delivery_radius_km: Number(radius), active,
      } });
      setVersion(v => v + 1);
      setSaved({ ...place, delivery_radius_km: Number(radius), active });
      setNote(active ? "Delivery settings saved." : "Delivery paused for nearby searches.");
    } catch (err) { setNote(message(err)); }
    finally { setBusy(false); }
  }

  return <section style={{ background: "#f5fbf6", color: "#173d29", padding: 20, borderRadius: 16, marginBottom: 20 }}>
    <h3>{communityId ? "Community delivery area" : "Grower pickup address and delivery area"}</h3>
    {!communityId && <>
      <p>Save a new point to make it the default for older listings. Earlier addresses remain available for new batches.</p>
      {points === null && <p role="alert">Could not load your address book. Refresh to retry.</p>}
      {points?.length > 0 && <ul>{points.map(p =>
        <li key={p.id}>{p.formatted_address} · {p.delivery_radius_km} km</li>)}</ul>}
      <p>The delivery switch applies to all your individual listings. Saved batch locations stay fixed.</p>
    </>}
    {saved && <p><strong>Saved pickup address</strong><br/>{saved.formatted_address}<br/>
      {saved.active ? saved.delivery_radius_km + " km delivery radius" : "Delivery paused"}</p>}
    <p role="status">{status === "loading" ? "Loading delivery settings…" : note}</p>
    {status === "error" && <button style={button} onClick={() => setRetry(n => n + 1)}>Retry</button>}
    {status === "ready" && <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
      <strong>Enter or edit the pickup address</strong>
      <form onSubmit={search} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input style={{ ...input, flex: 1, minWidth: 150 }} aria-label="Pickup address"
          placeholder="Street, landmark or postcode" value={query} maxLength={500}
          onChange={e => { setQuery(e.target.value); setPlace(null); setCenter(null); setMatches([]); setNote(""); }}/>
        <button style={button} disabled={query.trim().length < 3 || query.trim().length > 200}>Search</button>
      </form>
      <small>Address search by <a href="https://www.geoapify.com/">Geoapify</a></small>
      {matches.map((item, i) => <button key={i} type="button" style={{ ...button, display: "block", marginTop: 6 }}
        onClick={() => { setPlace(item); setQuery(item.formatted_address); setMatches([]); setNote(""); }}>
        {item.formatted_address}
      </button>)}
      {query.trim().length >= 3 && !place?.needsPin &&
        <button type="button" style={{ ...button, display: "block", marginTop: 10 }}
          onClick={() => {
            const start = place || center || saved;
            setPlace({ formatted_address: query.trim(), latitude: start?.latitude ?? 22.5,
              longitude: start?.longitude ?? 79, zoom: start ? 14 : 5, needsPin: true });
            setMatches([]);
            setNote("Zoom in and click the pickup point to confirm your typed address.");
          }}>Use typed address and mark pickup on map</button>}
      {place && <div style={{ pointerEvents: busy ? "none" : "auto" }}>
        <AddressMap needsPin={Boolean(place.needsPin)} initialZoom={place.zoom} latitude={place.latitude} longitude={place.longitude}
          onChange={coords => { setPlace(old => ({ ...old, ...coords, needsPin: false })); setNote(""); }}/>
      </div>}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, marginTop: 14 }}>
        <label>Radius in km <input type="number" min="0" step="any" style={{ ...input, width: 90 }}
          value={radius} onChange={e => { setRadius(e.target.value); setNote(""); }}/></label>
        <label><input type="checkbox" checked={active}
          onChange={e => { setActive(e.target.checked); setNote(""); }}/> Offer delivery</label>
        <button type="button" style={{ ...button, background: "#186543", color: "white" }}
          disabled={place?.needsPin || !place?.formatted_address || !(Number(radius) > 0) || !Number.isFinite(Number(radius))}
          onClick={save}>{busy ? "Working…" : communityId ? "Save delivery area" : "Save address as default"}</button>
      </div>
    </fieldset>}
  </section>;
}

