import type { BandId } from '@/lib/types';

export const BAND_STYLES: Record<BandId | 'neutral', { stroke: string; badge: string; text: string }> = {
  red: { stroke: '#dc2626', badge: 'bg-red-100 text-red-900 ring-red-300', text: 'text-red-700' },
  yellow: { stroke: '#d97706', badge: 'bg-amber-100 text-amber-900 ring-amber-300', text: 'text-amber-700' },
  green: { stroke: '#16a34a', badge: 'bg-green-100 text-green-900 ring-green-300', text: 'text-green-700' },
  neutral: { stroke: '#1d4ed8', badge: 'bg-blue-100 text-blue-900 ring-blue-300', text: 'text-blue-700' },
};

/** Semicircle gauge. Purely visual — callers provide the accessible text. */
export default function Gauge({
  value,
  band = 'neutral',
  label,
  sublabel,
  size = 280,
}: {
  value: number;
  band?: BandId | 'neutral';
  label?: string;
  sublabel?: string;
  size?: number;
}) {
  const v = Math.max(0, Math.min(100, value));
  const r = 90;
  const length = Math.PI * r;
  const offset = length * (1 - v / 100);
  return (
    <div className="relative mx-auto" style={{ width: size, maxWidth: '100%' }} aria-hidden="true">
      <svg viewBox="0 0 220 125" className="w-full">
        <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#e2e8f0" strokeWidth="18" strokeLinecap="round" />
        <path
          d="M 20 110 A 90 90 0 0 1 200 110"
          fill="none"
          stroke={BAND_STYLES[band].stroke}
          strokeWidth="18"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 600ms ease-out, stroke 300ms' }}
        />
      </svg>
      {label !== undefined && (
        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center leading-none">
          <span className="text-6xl font-extrabold tabular-nums tracking-tight sm:text-7xl">{label}</span>
          {sublabel && <span className="mt-1 text-base font-medium text-slate-600">{sublabel}</span>}
        </div>
      )}
    </div>
  );
}
