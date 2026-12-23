import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  UNSUPPORTED_DELIVERY_AREA_MESSAGE,
  normalizeIndianPinCode,
  type ServiceablePinCodeOption,
} from '../shared/checkoutValidation';
import { addressService } from '../services/addressService';

export function useServiceablePinCodes() {
  const [pincodes, setPincodes] = useState<ServiceablePinCodeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await addressService.getServiceablePinCodes();
      setPincodes(Array.isArray(data.pincodes) ? data.pincodes : []);
    } catch {
      setLoadError('Unable to verify delivery service areas right now.');
      setPincodes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pinMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of pincodes) {
      map.set(item.pincode, item.areaName || '');
    }
    return map;
  }, [pincodes]);

  const checkPinCode = useCallback(
    (rawPin: string): {
      validFormat: boolean;
      serviceable: boolean;
      areaName: string;
      message: string | null;
    } => {
      const cleaned = rawPin.trim();
      if (!cleaned) {
        return { validFormat: false, serviceable: false, areaName: '', message: null };
      }
      const normalized = normalizeIndianPinCode(cleaned);
      if (!normalized) {
        return {
          validFormat: false,
          serviceable: false,
          areaName: '',
          message:
            cleaned.length >= 6
              ? UNSUPPORTED_DELIVERY_AREA_MESSAGE
              : 'Enter a 6-digit Hyderabad PIN code.',
        };
      }
      if (loading) {
        return { validFormat: true, serviceable: false, areaName: '', message: 'Checking delivery availability...' };
      }
      if (pinMap.has(normalized)) {
        const areaName = pinMap.get(normalized) || '';
        return {
          validFormat: true,
          serviceable: true,
          areaName,
          message: areaName
            ? `Delivery available in ${areaName}, ${ALLOWED_DELIVERY_CITY}.`
            : `Delivery available for PIN code ${normalized}, ${ALLOWED_DELIVERY_CITY}.`,
        };
      }
      return {
        validFormat: true,
        serviceable: false,
        areaName: '',
        message: UNSUPPORTED_DELIVERY_AREA_MESSAGE,
      };
    },
    [loading, pinMap]
  );

  return {
    state: ALLOWED_DELIVERY_STATE,
    city: ALLOWED_DELIVERY_CITY,
    unsupportedMessage: UNSUPPORTED_DELIVERY_AREA_MESSAGE,
    pincodes,
    loading,
    loadError,
    refresh,
    checkPinCode,
  };
}
