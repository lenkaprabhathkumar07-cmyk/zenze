import React, { useState } from 'react';
import { Crosshair, Loader2, X } from 'lucide-react';
import {
  formatDeliveryCoordinates,
  parseCoordinatesPairInput,
} from '../shared/checkoutValidation';

export interface SelectedDeliveryCoordinates {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  capturedAt?: string | null;
}

interface DeliveryCoordinatesInputProps {
  id?: string;
  value: string;
  onChange: (nextText: string, parsed: SelectedDeliveryCoordinates | null) => void;
  compact?: boolean;
  onNotify?: (message: string) => void;
  inputClassName?: string;
  labelClassName?: string;
}

export function DeliveryCoordinatesInput({
  id = 'delivery-lat-lng',
  value,
  onChange,
  compact = false,
  onNotify,
  inputClassName,
  labelClassName,
}: DeliveryCoordinatesInputProps) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const parsedCheck = parseCoordinatesPairInput(value);
  const showFormatError = Boolean(value.trim() && parsedCheck.error);

  const handleTextChange = (rawText: string) => {
    setGeoError(null);
    const check = parseCoordinatesPairInput(rawText);
    if (check.coords) {
      onChange(rawText, {
        latitude: check.coords.latitude,
        longitude: check.coords.longitude,
        accuracyM: null,
        capturedAt: null,
      });
    } else {
      onChange(rawText, null);
    }
  };

  const handleUseCurrentLocation = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Location services are not available in this browser. Enter coordinates manually.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const formatted = formatDeliveryCoordinates(lat, lng);
        const accuracyM = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy * 100) / 100
          : null;
        const capturedAt = new Date().toISOString();

        onChange(formatted, {
          latitude: lat,
          longitude: lng,
          accuracyM,
          capturedAt,
        });
        setGeoError(null);
        setLocating(false);
        onNotify?.('Current GPS location captured.');
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Location permission denied. You can enter coordinates manually (e.g. 17.484706, 78.590394).');
        } else if (err.code === err.TIMEOUT) {
          setGeoError('Timed out fetching your location. Please try again or enter coordinates manually.');
        } else {
          setGeoError('Unable to detect your current location. Enter coordinates manually.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const defaultLabelClass = compact
    ? 'block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]'
    : 'block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]';

  const defaultInputClass = compact
    ? 'w-full px-3 py-2 pr-8 text-xs sm:text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]'
    : 'w-full px-3.5 py-2.5 pr-9 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]';

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={labelClassName || defaultLabelClass}>
          Latitude &amp; Longitude
        </label>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#8C1D2F]/35 dark:border-[#E06D7E]/35 bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#E06D7E] dark:hover:text-[#141413] text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          ) : (
            <Crosshair className="w-3 h-3 shrink-0" />
          )}
          <span>{locating ? 'Getting Location...' : 'Use Current Location'}</span>
        </button>
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="17.484706, 78.590394"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={showFormatError ? 'true' : undefined}
          className={inputClassName || defaultInputClass}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setGeoError(null);
              onChange('', null);
            }}
            aria-label="Clear coordinates"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {geoError && (
        <p className="text-[11px] text-[#B45309] dark:text-[#FCD34D]" role="alert">
          {geoError}
        </p>
      )}
      {!geoError && showFormatError && (
        <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]" role="alert">
          {parsedCheck.error}
        </p>
      )}
      {!geoError && !showFormatError && (
        <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Enter coordinates like 17.484706, 78.590394 or tap Use Current Location.
        </p>
      )}
    </div>
  );
}
