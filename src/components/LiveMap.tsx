'use client';

import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Custom inline SVG data URL icons aligned with the clinical teal palette
const medicalCrossIcon = new L.Icon({
  iconUrl: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%230F766E" stroke="%23ffffff" stroke-width="1.5" width="40" height="40"><circle cx="12" cy="12" r="10" fill="%23FFFFFF" stroke="%230F766E" stroke-width="2"/><path d="M12 7v10M7 12h10" stroke="%230F766E" stroke-width="3" stroke-linecap="round"/></svg>`,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40]
});

const hospitalIcon = new L.Icon({
  iconUrl: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23059669" stroke="%23ffffff" stroke-width="1.5" width="40" height="40"><circle cx="12" cy="12" r="10" fill="%23FFFFFF" stroke="%23059669" stroke-width="2"/><path d="M12 7v10M7 12h10" stroke="%23059669" stroke-width="3" stroke-linecap="round"/></svg>`,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40]
});

const userIcon = new L.Icon({
  iconUrl: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%230284C7" stroke="%23ffffff" stroke-width="1.5" width="30" height="30"><circle cx="12" cy="12" r="8" fill="%230284C7" stroke="%23ffffff" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="%23ffffff"/></svg>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
  popupAnchor: [0, -15]
});

function ChangeView({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom());
  }, [center, map]);
  return null;
}

interface LiveMapProps {
  lat: number;
  lng: number;
  driverName?: string;
  vehicleNumber?: string;
  hospitalLat?: number;
  hospitalLng?: number;
  hospitalName?: string;
  userLat?: number;
  userLng?: number;
  route?: [number, number][];
}

export default function LiveMap({
  lat,
  lng,
  driverName = "Driver",
  vehicleNumber = "MH-01-AX-1234",
  hospitalLat,
  hospitalLng,
  hospitalName = "Hospital",
  userLat,
  userLng,
  route
}: LiveMapProps) {
  const position: [number, number] = [lat, lng];

  return (
    <div className="w-full h-96 rounded-2xl overflow-hidden border border-[#E5E7EB] shadow-sm relative z-0 isolate">
      <MapContainer
        center={position}
        zoom={13}
        scrollWheelZoom={true}
        style={{ width: '100%', height: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ChangeView center={position} />

        {route && <Polyline positions={route} pathOptions={{ color: '#0F766E', weight: 4 }} />}

        {/* Ambulance Marker */}
        <Marker position={position} icon={medicalCrossIcon}>
          <Popup>
            <div className="text-[#111827] font-sans p-1">
              <div className="font-bold text-xs uppercase tracking-wide">Ambulance {vehicleNumber}</div>
              <div className="text-[11px] text-[#6B7280] mt-0.5">Driver: {driverName}</div>
              <div className="text-[10px] font-mono text-[#059669] mt-1">Status: Active Telemetry</div>
            </div>
          </Popup>
        </Marker>

        {/* Selected Hospital Marker */}
        {hospitalLat && hospitalLng && (
          <Marker position={[hospitalLat, hospitalLng]} icon={hospitalIcon}>
            <Popup>
              <div className="text-[#111827] font-sans p-1">
                <div className="font-bold text-xs text-[#0F766E]">{hospitalName}</div>
                <div className="text-[10px] text-[#6B7280] mt-0.5">Destination Hospital</div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* User GPS Position Marker */}
        {userLat && userLng && (
          <Marker position={[userLat, userLng]} icon={userIcon}>
            <Popup>
              <div className="text-[#111827] font-sans p-1">
                <div className="font-bold text-xs text-[#0284C7]">Current Location</div>
                <div className="text-[10px] text-[#6B7280] mt-0.5">Detected GPS Coordinates</div>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
}
