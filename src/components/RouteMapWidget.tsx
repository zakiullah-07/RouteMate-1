import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Car, Crosshair, MapPin, Navigation, Search, X } from 'lucide-react';
import type { GeoPoint, LiveDriverLocation, RouteStop } from '../types/routemate';

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const c =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
}

function triggerQuotaBannerIfRateLimited(err: unknown) {
  const msg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err ?? '');
  if (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('Quota')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface RouteOverlayProps {
  mapIdAttr: string;
  origin?: GeoPoint;
  destination?: GeoPoint;
  waypoints?: GeoPoint[];
  driverLocation?: GeoPoint;
  onMetrics?: (metrics: { distanceKm: number; durationMinutes: number } | null) => void;
}

const RouteOverlay: React.FC<RouteOverlayProps> = ({
  mapIdAttr,
  origin,
  destination,
  waypoints,
  driverLocation,
  onMetrics,
}) => {
  const map = useMap(mapIdAttr);
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const inFlightRef = useRef(false);
  const lastFetchedKeyRef = useRef('');

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination
    ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
    : '';
  const waypointsKey = (waypoints ?? [])
    .slice(0, 6)
    .map((w) => `${w.lat.toFixed(4)},${w.lng.toFixed(4)}`)
    .join(';');

  useEffect(() => {
    if (!map) return;

    // Fit map bounds around available pins smoothly whenever coordinates update
    const pts = [origin, destination, driverLocation, ...(waypoints ?? [])].filter(
      (p): p is GeoPoint => Boolean(p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    );
    if (pts.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      pts.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { top: 44, right: 36, bottom: 44, left: 36 });
    } else if (pts.length === 1) {
      map.panTo(pts[0]);
    }
  }, [map, originKey, destKey, waypointsKey, driverLocation?.lat, driverLocation?.lng]);

  useEffect(() => {
    if (!map || !routesLib || !origin || !destination) return;
    const reqKey = `${originKey}|${destKey}|${waypointsKey}`;
    if (!reqKey || inFlightRef.current || lastFetchedKeyRef.current === reqKey) return;

    let cancelled = false;
    inFlightRef.current = true;

    const intermediates = (waypoints ?? []).slice(0, 5).map((pt) => ({
      location: { lat: pt.lat, lng: pt.lng },
    }));

    routesLib.Route.computeRoutes({
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      intermediates: intermediates.length > 0 ? intermediates : undefined,
      travelMode: google.maps.TravelMode.DRIVING,
      fields: ['path', 'distanceMeters', 'durationMillis'],
    })
      .then((result) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = reqKey;
        inFlightRef.current = false;

        polylinesRef.current.forEach((line) => line.setMap(null));
        polylinesRef.current = [];

        const primaryRoute = result.routes?.[0];
        if (!primaryRoute) {
          onMetrics?.(null);
          return;
        }

        const created = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#059669',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          },
        });
        created.forEach((line) => line.setMap(map));
        polylinesRef.current = created;

        if (primaryRoute.distanceMeters || primaryRoute.durationMillis) {
          onMetrics?.({
            distanceKm: Math.round(((primaryRoute.distanceMeters ?? 0) / 1000) * 10) / 10,
            durationMinutes: Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000)),
          });
        }
      })
      .catch((err) => {
        lastFetchedKeyRef.current = reqKey;
        inFlightRef.current = false;
        triggerQuotaBannerIfRateLimited(err);
        // Fallback straight-line metric so UI stays informative
        const fallbackKm = Math.round(haversineDistanceKm(origin, destination) * 10) / 10;
        onMetrics?.({
          distanceKm: fallbackKm,
          durationMinutes: Math.max(5, Math.round((fallbackKm / 45) * 60)),
        });
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((line) => line.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, originKey, destKey, waypointsKey]);

  return null;
};

export interface RouteMapWidgetProps {
  origin?: GeoPoint;
  originLabel?: string;
  destination?: GeoPoint;
  destinationLabel?: string;
  waypoints?: RouteStop[];
  customPin?: GeoPoint;
  customPinLabel?: string;
  liveDriverLocation?: LiveDriverLocation;
  heightClass?: string;
  quotaExceeded?: boolean;
  selectableHint?: string;
  onMapClickSelect?: (coords: GeoPoint) => void;
}

export const RouteMapWidget: React.FC<RouteMapWidgetProps> = ({
  origin,
  originLabel,
  destination,
  destinationLabel,
  waypoints,
  customPin,
  customPinLabel,
  liveDriverLocation,
  heightClass = 'h-[240px]',
  quotaExceeded = false,
  selectableHint,
  onMapClickSelect,
}) => {
  const reactId = useId();
  const mapIdAttr = `rm-map-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [routeMetrics, setRouteMetrics] = useState<{
    distanceKm: number;
    durationMinutes: number;
  } | null>(null);

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const canRenderGoogleMap = Boolean(apiKey && !quotaExceeded);

  const defaultCenter: GeoPoint =
    liveDriverLocation ??
    customPin ??
    origin ??
    destination ?? { lat: 33.6844, lng: 73.0479 };

  const waypointCoords = (waypoints ?? [])
    .map((w) => w.coords)
    .filter((c): c is GeoPoint => Boolean(c));

  const approxDistanceKm =
    origin && destination ? Math.round(haversineDistanceKm(origin, destination) * 10) / 10 : null;

  if (!canRenderGoogleMap) {
    return (
      <div className="rounded-xl border border-[#E5E9F0] bg-[#F8FAFC] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B1220]">
            <Navigation className="w-4 h-4 text-[#059669]" />
            <span>Route Coordinates Preview</span>
          </div>
          {approxDistanceKm !== null && (
            <span className="text-[11px] font-mono font-bold text-[#059669] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
              ~{approxDistanceKm} km
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {origin && (
            <div className="bg-white border border-[#E5E9F0] rounded-lg px-2.5 py-2">
              <p className="font-bold text-[#059669] text-[10px] uppercase">Pickup / Origin</p>
              <p className="font-semibold text-[#0B1220] truncate">{originLabel || 'Origin'}</p>
              <p className="font-mono text-[11px] text-[#64748B]">
                {origin.lat.toFixed(4)}, {origin.lng.toFixed(4)}
              </p>
            </div>
          )}
          {destination && (
            <div className="bg-white border border-[#E5E9F0] rounded-lg px-2.5 py-2">
              <p className="font-bold text-rose-600 text-[10px] uppercase">Drop-off</p>
              <p className="font-semibold text-[#0B1220] truncate">
                {destinationLabel || 'Destination'}
              </p>
              <p className="font-mono text-[11px] text-[#64748B]">
                {destination.lat.toFixed(4)}, {destination.lng.toFixed(4)}
              </p>
            </div>
          )}
        </div>
        {liveDriverLocation && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 flex items-center justify-between">
            <span>Live Driver Pin Active</span>
            <span className="font-mono">
              {liveDriverLocation.lat.toFixed(4)}, {liveDriverLocation.lng.toFixed(4)}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative rounded-xl overflow-hidden border border-[#E5E9F0] shadow-xs bg-[#EEF2F7]">
        <div className={`w-full ${heightClass} relative`}>
          <GoogleMap
            id={mapIdAttr}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={defaultCenter}
            defaultZoom={12}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            onClick={(ev) => {
              if (!onMapClickSelect || !ev.detail.latLng) return;
              onMapClickSelect({
                lat: Number(ev.detail.latLng.lat.toFixed(6)),
                lng: Number(ev.detail.latLng.lng.toFixed(6)),
              });
            }}
            style={{ width: '100%', height: '100%' }}
          >
            {origin && (
              <AdvancedMarker position={origin} title={originLabel || 'Origin'}>
                <Pin background="#059669" borderColor="#065F46" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}

            {destination && (
              <AdvancedMarker position={destination} title={destinationLabel || 'Destination'}>
                <Pin background="#DC2626" borderColor="#991B1B" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}

            {(waypoints ?? []).map((wp, idx) =>
              wp.coords ? (
                <AdvancedMarker
                  key={`${wp.name}-${idx}`}
                  position={wp.coords}
                  title={`${wp.name} (${wp.eta})`}
                >
                  <Pin
                    background="#F59E0B"
                    borderColor="#B45309"
                    glyphColor="#FFFFFF"
                    scale={0.78}
                  />
                </AdvancedMarker>
              ) : null
            )}

            {customPin && (
              <AdvancedMarker position={customPin} title={customPinLabel || 'Selected Pin'}>
                <Pin background="#2563EB" borderColor="#1E40AF" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}

            {liveDriverLocation && (
              <AdvancedMarker
                position={{ lat: liveDriverLocation.lat, lng: liveDriverLocation.lng }}
                title="Live Driver Location"
              >
                <div className="flex items-center justify-center w-9 h-9 rounded-full bg-[#0B1220] text-white border-2 border-emerald-400 shadow-lg animate-pulse">
                  <Car className="w-4 h-4 text-emerald-300" />
                </div>
              </AdvancedMarker>
            )}

            <RouteOverlay
              mapIdAttr={mapIdAttr}
              origin={origin}
              destination={destination}
              waypoints={waypointCoords}
              driverLocation={liveDriverLocation}
              onMetrics={setRouteMetrics}
            />
          </GoogleMap>
        </div>

        {/* Distance / Duration Overlay Badge */}
        {(routeMetrics || approxDistanceKm !== null) && (
          <div className="absolute top-2.5 left-2.5 bg-white/95 backdrop-blur border border-[#E5E9F0] rounded-lg px-2.5 py-1 shadow-sm flex items-center gap-2 text-[11px] font-bold text-[#0B1220]">
            <Navigation className="w-3.5 h-3.5 text-[#059669]" />
            <span>
              {routeMetrics
                ? `${routeMetrics.distanceKm} km · ~${routeMetrics.durationMinutes} min`
                : `~${approxDistanceKm} km`}
            </span>
          </div>
        )}

        {selectableHint && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 pointer-events-none flex justify-center">
            <span className="bg-[#0B1220]/85 text-white text-[11px] font-semibold px-3 py-1 rounded-lg shadow">
              {selectableHint}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

interface PlacesSearchInputProps {
  label: string;
  value: string;
  placeholder: string;
  coords?: GeoPoint;
  quotaExceeded?: boolean;
  onChangeText: (text: string) => void;
  onSelectPlace: (address: string, coords: GeoPoint) => void;
  presets?: string[];
}

export const PlacesSearchInput: React.FC<PlacesSearchInputProps> = ({
  label,
  value,
  placeholder,
  coords,
  quotaExceeded = false,
  onChangeText,
  onSelectPlace,
  presets = [],
}) => {
  const placesLib = useMapsLibrary('places');
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<
    Array<{
      placeId: string;
      mainText: string;
      secondaryText: string;
      prediction: google.maps.places.PlacePrediction;
    }>
  >([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const canUsePlaces = Boolean(apiKey && !quotaExceeded && placesLib);

  useEffect(() => {
    if (!canUsePlaces || !focused || value.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        if (!placesLib) return;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: value.trim(),
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ['pk'],
          });
        if (cancelled) return;
        const parsed = (raw ?? [])
          .filter((s) => Boolean(s.placePrediction))
          .slice(0, 5)
          .map((s) => {
            const p = s.placePrediction!;
            return {
              placeId: p.placeId,
              mainText: p.mainText?.text || p.text.text,
              secondaryText: p.secondaryText?.text || '',
              prediction: p,
            };
          });
        setSuggestions(parsed);
      } catch (err) {
        triggerQuotaBannerIfRateLimited(err);
        setSuggestions([]);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, focused, canUsePlaces, placesLib]);

  const handleChooseSuggestion = async (item: {
    placeId: string;
    mainText: string;
    secondaryText: string;
    prediction: google.maps.places.PlacePrediction;
  }) => {
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({ fields: ['location', 'displayName', 'formattedAddress'] });
      sessionTokenRef.current = null;
      setSuggestions([]);
      setFocused(false);
      const labelText =
        place.displayName || item.mainText || place.formattedAddress || value;
      if (place.location) {
        onSelectPlace(labelText, {
          lat: Number(place.location.lat().toFixed(6)),
          lng: Number(place.location.lng().toFixed(6)),
        });
      } else {
        onChangeText(labelText);
      }
    } catch (err) {
      triggerQuotaBannerIfRateLimited(err);
      onChangeText(item.mainText);
      setSuggestions([]);
      setFocused(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) return;
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const pt = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        onSelectPlace(`My GPS Pin (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`, pt);
      },
      () => {
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  return (
    <div className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold uppercase tracking-wide text-[#475569]">
          {label}
        </label>
        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={locatingGps}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669] hover:text-[#047857] cursor-pointer disabled:opacity-50"
        >
          <Crosshair className="w-3 h-3" />
          <span>{locatingGps ? 'Locating...' : 'Use GPS'}</span>
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 180)}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder={placeholder}
          className="w-full h-11 pl-9 pr-9 rounded-xl border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0B1220] focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChangeText('')}
            aria-label="Clear location"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0B1220] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {coords && (
        <p className="text-[11px] font-mono text-[#059669] flex items-center gap-1">
          <MapPin className="w-3 h-3" />
          <span>
            Pinned: {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
          </span>
        </p>
      )}

      {focused && suggestions.length > 0 && (
        <div className="absolute z-40 left-0 right-0 mt-1 rounded-xl border border-[#E5E9F0] bg-white shadow-xl overflow-hidden">
          {suggestions.map((item) => (
            <button
              key={item.placeId}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                void handleChooseSuggestion(item);
              }}
              className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 border-b border-[#F1F5F9] last:border-none cursor-pointer"
            >
              <p className="text-sm font-bold text-[#0B1220]">{item.mainText}</p>
              {item.secondaryText && (
                <p className="text-[11px] text-[#64748B] truncate">{item.secondaryText}</p>
              )}
            </button>
          ))}
        </div>
      )}

      {presets.length > 0 && !value.trim() && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {presets.slice(0, 4).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChangeText(p)}
              className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#F1F5F9] hover:bg-emerald-50 text-[#334155] border border-[#E2E8F0] cursor-pointer"
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
