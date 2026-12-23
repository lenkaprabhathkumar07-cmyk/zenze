import React, { useState } from 'react';
import { Check, ClipboardPaste, Copy } from 'lucide-react';
import {
  normalizeIpAddressInput,
  validateOptionalIpAddress,
  validateRequiredIpAddress,
} from '../shared/ipAddress.ts';

interface IpAddressInputProps {
  id: string;
  label?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  helperText?: string;
  inputClassName?: string;
  labelClassName?: string;
  compact?: boolean;
  required?: boolean;
  showErrorWhenEmpty?: boolean;
  onNotify?: (message: string) => void;
}

export function IpAddressInput({
  id,
  label = 'IP Address',
  value,
  onChange,
  placeholder = 'e.g. 192.168.1.10 or 2001:db8::1',
  helperText,
  inputClassName = 'w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]',
  labelClassName = 'block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1',
  compact = false,
  required = false,
  showErrorWhenEmpty = false,
  onNotify,
}: IpAddressInputProps) {
  const [copied, setCopied] = useState(false);
  const [touched, setTouched] = useState(false);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);

  const effectiveHelperText =
    helperText ??
    (required
      ? 'Required — supports IPv4 and IPv6. Copy and paste your IP address below.'
      : 'Optional reference only — not used as your physical delivery location. Supports IPv4 and IPv6.');

  const validation = required
    ? validateRequiredIpAddress(value)
    : validateOptionalIpAddress(value);
  const hasValue = value.trim().length > 0;
  const shouldShowError =
    Boolean(validation.error) && (hasValue || (required && (touched || showErrorWhenEmpty)));

  const handlePasteEvent = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text');
    if (pasted !== undefined) {
      e.preventDefault();
      setClipboardHint(null);
      setTouched(true);
      onChange(normalizeIpAddressInput(pasted));
    }
  };

  const handlePasteClick = async () => {
    setClipboardHint(null);
    setTouched(true);
    try {
      if (!navigator.clipboard?.readText) {
        setClipboardHint('Use Ctrl+V / Cmd+V to paste directly into the field.');
        return;
      }
      const text = await navigator.clipboard.readText();
      const cleaned = normalizeIpAddressInput(text);
      if (!cleaned) {
        setClipboardHint('Clipboard is empty.');
        return;
      }
      onChange(cleaned);
      onNotify?.('IP address pasted.');
    } catch {
      setClipboardHint('Clipboard access blocked. Use Ctrl+V / Cmd+V or long-press to paste.');
    }
  };

  const handleCopyClick = async () => {
    const cleaned = normalizeIpAddressInput(value);
    if (!cleaned) return;
    setClipboardHint(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleaned);
      } else {
        const temp = document.createElement('textarea');
        temp.value = cleaned;
        temp.setAttribute('readonly', 'true');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      onNotify?.('IP address copied.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setClipboardHint('Select the IP address and press Ctrl+C / Cmd+C to copy.');
    }
  };

  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={id} className={labelClassName}>
          {label}{' '}
          {required ? (
            <span className="text-[#DC2626] dark:text-[#F87171] font-semibold" aria-hidden="true">
              *
            </span>
          ) : (
            <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
          )}
        </label>
      )}
      <div className="flex flex-col sm:flex-row sm:items-stretch gap-2">
        <input
          id={id}
          name="ipAddress"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={64}
          required={required}
          aria-required={required || undefined}
          value={value}
          onChange={(e) => {
            setClipboardHint(null);
            onChange(e.target.value.replace(/[\r\n\t]+/g, ''));
          }}
          onBlur={() => {
            setTouched(true);
            const cleaned = normalizeIpAddressInput(value);
            if (cleaned !== value) {
              onChange(cleaned);
            }
          }}
          onPaste={handlePasteEvent}
          placeholder={placeholder}
          aria-invalid={shouldShowError ? true : undefined}
          aria-describedby={`${id}-help`}
          className={`${inputClassName} font-mono-tabular flex-1 min-w-0 ${
            shouldShowError ? '!border-[#DC2626] dark:!border-[#F87171]' : ''
          }`}
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handlePasteClick()}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] font-medium cursor-pointer transition-colors ${
              compact ? 'px-2.5 py-2 text-[11px]' : 'px-3 py-2.5 text-xs'
            }`}
            aria-label="Paste IP address from clipboard"
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span>Paste</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyClick()}
            disabled={!hasValue}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
              compact ? 'px-2.5 py-2 text-[11px]' : 'px-3 py-2.5 text-xs'
            }`}
            aria-label="Copy IP address"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0 text-[#15803D] dark:text-[#4ADE80]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {shouldShowError ? (
        <p id={`${id}-help`} className="text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5]">
          {validation.error}
        </p>
      ) : hasValue && validation.version ? (
        <p id={`${id}-help`} className="text-[11px] text-[#15803D] dark:text-[#86EFAC]">
          Valid IPv{validation.version} address.
        </p>
      ) : (
        <p id={`${id}-help`} className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          {effectiveHelperText}
        </p>
      )}

      {clipboardHint && (
        <p className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E]">{clipboardHint}</p>
      )}
    </div>
  );
}
