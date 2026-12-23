import { useEffect, useRef } from "react";

import L from "leaflet";

import "leaflet/dist/leaflet.css";

export default function AddressMap({
  latitude,
  longitude,
  onChange,
  needsPin = false,
  initialZoom = 17,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const callbackRef = useRef(onChange);

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const map = L.map(containerRef.current);

    mapRef.current = map;

    L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      }
    ).addTo(map);

    const icon = L.divIcon({
      className: "gn-address-pin",
      html: '<span style="font-size:32px">📍</span>',
      iconSize: [32, 38],
      iconAnchor: [16, 36],
    });

    const marker = L.marker([0, 0], {
      draggable: true,
      icon,
    });

    markerRef.current = marker;

    function updatePin(latlng) {
      marker.setLatLng(latlng);

      callbackRef.current({
        latitude: latlng.lat,
        longitude: latlng.lng,
      });
    }

    marker.on("dragend", () => {
      updatePin(marker.getLatLng());
    });

    map.on("click", (event) => {
      if (map.getZoom() < 16) {
        map.setView(event.latlng, Math.min(16, map.getZoom() + 4));
        return;
      }
      updatePin(event.latlng);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;

    const position = [latitude, longitude];

    if (needsPin) markerRef.current.remove();
    else markerRef.current.setLatLng(position).addTo(mapRef.current);

    mapRef.current.setView(position, needsPin ? initialZoom : 17);

    mapRef.current.invalidateSize();
  }, [latitude, longitude, needsPin, initialZoom]);

  return (
    <div>
      <div
        ref={containerRef}
        style={{
          height: "240px",
          width: "100%",
          borderRadius: "16px",
          overflow: "hidden",
          marginTop: "16px",
        }}
      />

      <p style={{ fontSize: "13px", color: "#66776a" }}>
        Click to zoom in, then click your entrance to place the pin. Drag to adjust.
      </p>
    </div>
  );
}
