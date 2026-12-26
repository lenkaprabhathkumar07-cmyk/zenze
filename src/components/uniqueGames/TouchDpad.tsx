import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';

interface TouchDpadProps {
  onMove: (dx: number, dy: number) => void;
  accent?: string;
  surface?: string;
  border?: string;
}

export function TouchDpad({ onMove, accent = '#F59E0B', surface = '#1F242C', border = '#384152' }: TouchDpadProps) {
  const btnCls =
    'flex items-center justify-center w-12 h-12 rounded-xl border active:scale-95 transition-transform cursor-pointer touch-manipulation select-none';
  const style = { backgroundColor: surface, borderColor: border, color: accent };

  return (
    <div className="grid grid-cols-3 gap-1.5 w-[156px] mx-auto select-none" aria-label="Movement controls">
      <div />
      <button type="button" onClick={() => onMove(0, -1)} className={btnCls} style={style} aria-label="Move Up">
        <ArrowUp className="w-5 h-5" />
      </button>
      <div />
      <button type="button" onClick={() => onMove(-1, 0)} className={btnCls} style={style} aria-label="Move Left">
        <ArrowLeft className="w-5 h-5" />
      </button>
      <button type="button" onClick={() => onMove(0, 1)} className={btnCls} style={style} aria-label="Move Down">
        <ArrowDown className="w-5 h-5" />
      </button>
      <button type="button" onClick={() => onMove(1, 0)} className={btnCls} style={style} aria-label="Move Right">
        <ArrowRight className="w-5 h-5" />
      </button>
    </div>
  );
}
