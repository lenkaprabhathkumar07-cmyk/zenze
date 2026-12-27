import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Check,
  Copy,
  Crosshair,
  Loader2,
  MapPin,
  Trash2,
} from 'lucide-react';
import { formatDeliveryCoordinates } from '../shared/checkoutValidation';

export interface SelectedGpsLocation {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  capturedAt?: string | null;
}

interface DeliveryLocationPickerProps {
  value: SelectedGpsLocation | null;
  onChange: (next: SelectedGpsLocation | null) => void;
  compact?: boolean;
  onNotify?: (message: string) => void;
}

const MAPS_API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
// Viewport-only initial center when no pin has been selected yet (never stored or submitted).
const UNPINNED_VIEWPORT_CENTER = { lat: 17.385044, lng: 78.486671 };

function MapViewportSync({
  target,
  panKey,
}: {
  target: { lat: number; lng: number } | null;
  panKey: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !target) return;
    map.panTo({ lat: target.lat, lng: target.lng });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 16) {
      map.setZoom(17);
    }
  }, [map, target?.lat, target?.lng, panKey]);

  return null;
}

export function DeliveryLocationPicker({
  value,
  onChange,
  compact = false,
  onNotify,
}: DeliveryLocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [panKey, setPanKey] = useState(0);

  const hasValidPin =
    value !== null &&
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    value.longitude >= -180 &&
    value.longitude <= 180 &&
    !(value.latitude === 0 && value.longitude === 0);

  const pinPosition = hasValidPin
    ? { lat: value.latitude, lng: value.longitude }
    : null;

  const formattedCoords = hasValidPin
    ? formatDeliveryCoordinates(value.latitude, value.longitude)
    : '';

  const applyManualPin = useCallback(
    (lat: number, lng: number, label: string) => {
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180 ||
        (lat === 0 && lng === 0)
      ) {
        return;
      }
      const next: SelectedGpsLocation = {
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        accuracyM: null,
        capturedAt: new Date().toISOString(),
      };
      setStatusError(null);
      setStatusMessage(label);
      onChange(next);
    },
    [onChange]
  );

  const handleUseCurrentLocation = () => {
    setStatusError(null);
    setStatusMessage(null);

    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setStatusError(
        'Your browser does not support GPS location. Please enter your delivery address manually or place a pin on the map.'
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const acc = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy * 100) / 100
          : null;
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180 ||
          (lat === 0 && lng === 0)
        ) {
          setStatusError(
            'Unable to read valid GPS coordinates from your device. Please enter your address manually.'
          );
          return;
        }
        onChange({
          latitude: lat,
          longitude: lng,
          accuracyM: acc,
          capturedAt: new Date().toISOString(),
        });
        setPanKey((k) => k + 1);
        const msg =
          acc !== null
            ? `GPS location captured (accuracy ~${Math.round(acc)} m). You can drag the pin to fine-tune your exact doorstep.`
            : 'GPS location captured. You can drag the pin to fine-tune your exact doorstep.';
        setStatusMessage(msg);
        onNotify?.('Current GPS delivery location captured.');
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setStatusError(
            'Location permission was denied. No problem — you can continue with manual address entry below or tap on the map to place a pin.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatusError(
            'GPS position is currently unavailable on this device. Please continue entering your address manually or tap on the map.'
          );
        } else if (err.code === err.TIMEOUT) {
          setStatusError(
            'GPS request timed out. Please try again outdoors or continue entering your address manually.'
          );
        } else {
          setStatusError(
            'Could not access your GPS location. Please enter your address manually or place a pin on the map.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      const latLng = event.detail.latLng;
      if (!latLng) return;
      applyManualPin(
        latLng.lat,
        latLng.lng,
        'Pin moved. Double-check the coordinates below before placing your order.'
      );
    },
    [applyManualPin]
  );

  const handleMarkerDragEnd = useCallback(
    (event: { latLng?: { lat: () => number; lng: () => number } | null }) => {
      const lat = event.latLng?.lat();
      const lng = event.latLng?.lng();
      if (lat === undefined || lng === undefined) return;
      applyManualPin(
        lat,
        lng,
        'Pin adjusted manually. Exact delivery coordinates updated.'
      );
    },
    [applyManualPin]
  );

  const handleCopyCoords = async () => {
    if (!formattedCoords) return;
    try {
      await navigator.clipboard.writeText(formattedCoords);
      setCopied(true);
      onNotify?.('GPS coordinates copied.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify?.(`Coordinates: ${formattedCoords}`);
    }
  };

  const handleClearPin = () => {
    onChange(null);
    setStatusError(null);
    setStatusMessage('Delivery pin cleared. You can continue with manual address entry.');
  };

  return (
    <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            <MapPin className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
            <span>Exact GPS Delivery Location</span>
            <span className="font-normal text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              (Optional)
            </span>
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] leading-snug">
            We only read your GPS after you tap the button below and allow browser permission. Never tracked silently and separate from your IP address.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locating}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {locating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{locating ? 'Getting GPS...' : 'Use Current Location'}</span>
          </button>
          {hasValidPin && (
            <button
              type="button"
              onClick={handleClearPin}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-[#57544F] dark:text-[#B5B0A8] hover:text-[#DC2626] text-xs font-medium cursor-pointer"
              aria-label="Clear GPS pin"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FEF2F2] dark:bg-[#451A1A]/70 border border-[#FECACA] dark:border-[#7F1D1D] text-[11px] text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusError}</span>
        </div>
      )}

      {statusMessage && !statusError && (
        <p className="text-[11px] text-[#15803D] dark:text-[#86EFAC] font-medium">
          {statusMessage}
        </p>
      )}

      {/* Interactive Map */}
      {MAPS_API_KEY ? (
        <div className="space-y-1.5">
          <div
            className={`w-full rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#16161A] ${
              compact ? 'h-[220px]' : 'h-[270px] sm:h-[310px]'
            }`}
          >
            <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} region="IN" language="en">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={pinPosition || UNPINNED_VIEWPORT_CENTER}
                defaultZoom={pinPosition ? 17 : 12}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={handleMapClick}
                className="w-full h-full"
              >
                <MapViewportSync target={pinPosition} panKey={panKey} />
                {pinPosition && (
                  <AdvancedMarker
                    position={pinPosition}
                    draggable
                    title="Delivery pin — drag to adjust"
                    onDragEnd={handleMarkerDragEnd}
                  >
                    <Pin
                      background="#8C1D2F"
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            {hasValidPin
              ? 'Drag the red pin or tap anywhere on the map to adjust your exact doorstep location.'
              : 'No pin selected yet. Tap "Use Current Location" or tap directly on the map to drop your delivery pin.'}
          </p>
        </div>
      ) : (
        <div className="p-3 rounded-lg border border-dashed border-[#D6CFC5] dark:border-[#343038] bg-white dark:bg-[#16161A] text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Interactive map preview is unavailable right now. You can still tap &ldquo;Use Current Location&rdquo; above to capture exact GPS coordinates or enter your delivery address manually.
        </div>
      )}

      {/* Explicit Coordinate Readout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
            Latitude
          </div>
          <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {hasValidPin ? value.latitude.toFixed(6) : 'Not captured'}
          </div>
        </div>
        <div className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
            Longitude
          </div>
          <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {hasValidPin ? value.longitude.toFixed(6) : 'Not captured'}
          </div>
        </div>
      </div>

      {hasValidPin && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
          <div className="text-[#57544F] dark:text-[#B5B0A8] font-mono-tabular break-all">
            Selected GPS: <strong className="text-[#141413] dark:text-[#F5F3EE]">{formattedCoords}</strong>
            {value.accuracyM != null && Number.isFinite(value.accuracyM)
              ? ` · ±${Math.round(value.accuracyM)} m`
              : ''}
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCoords()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] font-medium cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[#15803D]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Coordinates</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
