import React, { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { Check, Copy, MapPin, Navigation } from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  formatDeliveryCoordinates,
} from '../shared/checkoutValidation';

interface AdminDeliveryMapCardProps {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  accuracyM?: number | null;
  capturedAt?: string | null;
  writtenAddressLines: string[];
  customerName?: string;
}

const MAPS_API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

export function AdminDeliveryMapCard({
  latitude,
  longitude,
  accuracyM,
  capturedAt,
  writtenAddressLines,
  customerName,
}: AdminDeliveryMapCardProps) {
  const [copied, setCopied] = useState(false);

  const hasValidCoords =
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude)) &&
    Number(latitude) >= -90 &&
    Number(latitude) <= 90 &&
    Number(longitude) >= -180 &&
    Number(longitude) <= 180 &&
    !(Number(latitude) === 0 && Number(longitude) === 0);

  const lat = hasValidCoords ? Number(latitude) : 0;
  const lng = hasValidCoords ? Number(longitude) : 0;
  const formatted = hasValidCoords ? formatDeliveryCoordinates(lat, lng) : '';
  const directionsUrl = hasValidCoords ? buildGoogleMapsDirectionsUrl(lat, lng) : null;

  const handleCopy = async () => {
    if (!formatted) return;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore restricted clipboard contexts
    }
  };

  if (!hasValidCoords) {
    return (
      <div className="p-3.5 rounded-xl border border-dashed border-[#D6CFC5] dark:border-[#343038] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-[#141413] dark:text-[#F5F3EE]">
          <MapPin className="w-3.5 h-3.5 text-[#6B6862]" />
          <span>GPS Delivery Pin</span>
        </div>
        <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          No GPS coordinates were captured for this order. Use the written delivery address above.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
          <MapPin className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
          <span>Delivery Location (Latitude &amp; Longitude)</span>
        </div>
        {directionsUrl && (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-semibold transition-colors"
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            <span>Navigate to Customer</span>
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
        <div className="md:col-span-7">
          {MAPS_API_KEY ? (
            <div className="w-full h-[220px] sm:h-[250px] rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#16161A]">
              <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} region="IN" language="en">
                <GoogleMap
                  key={`${lat.toFixed(6)},${lng.toFixed(6)}`}
                  mapId="DEMO_MAP_ID"
                  defaultCenter={{ lat, lng }}
                  defaultZoom={16}
                  gestureHandling="greedy"
                  streetViewControl={false}
                  mapTypeControl={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  className="w-full h-full"
                >
                  <AdvancedMarker
                    position={{ lat, lng }}
                    title={customerName ? `${customerName} delivery pin` : 'Customer delivery pin'}
                  >
                    <Pin
                      background="#8C1D2F"
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <div className="w-full h-[180px] rounded-lg border border-dashed border-[#D6CFC5] dark:border-[#343038] bg-white dark:bg-[#16161A] flex items-center justify-center p-4 text-center text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Map preview unavailable. Use &ldquo;Navigate to Customer&rdquo; to open directions in Google Maps.
            </div>
          )}
        </div>

        <div className="md:col-span-5 flex flex-col justify-between gap-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-3">
          <div className="space-y-2.5">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Latitude &amp; Longitude
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold text-[#141413] dark:text-[#F5F3EE] break-all">
                  {formatted}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[10px] font-medium cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-[#15803D]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              {accuracyM != null && Number.isFinite(accuracyM) && (
                <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                  GPS Accuracy: ±{Math.round(accuracyM)} m
                </p>
              )}
              {capturedAt && (
                <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                  Captured: {capturedAt}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] mb-1">
                Written Delivery Address
              </div>
              {writtenAddressLines.length > 0 ? (
                <div className="space-y-0.5 text-[11px] text-[#3F3C37] dark:text-[#D5D1C8] break-words">
                  {writtenAddressLines.map((line, idx) => (
                    <div key={idx}>{line}</div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#6B6862]">No written address recorded.</div>
              )}
            </div>
          </div>

          <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
            Saved coordinates remain locked to this order.
          </p>
        </div>
      </div>
    </div>
  );
}
