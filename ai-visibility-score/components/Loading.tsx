'use client';
import { useEffect, useState } from 'react';
import type { Messages } from '@/lib/i18n';
import type { StepId } from '@/lib/types';
import Gauge from './Gauge';

export const STEP_ORDER: StepId[] = ['homepage', 'robots', 'llms', 'sitemap', 'scoring'];

export default function Loading({ t, domain, done }: { t: Messages; domain: string; done: StepId[] }) {
  // Creep forward between real events so the gauge never looks frozen.
  const [creep, setCreep] = useState(4);
  useEffect(() => {
    const id = setInterval(() => setCreep((c) => Math.min(c + 2, 15)), 500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => setCreep(0), [done.length]);

  const real = (done.length / STEP_ORDER.length) * 100;
  const pct = Math.min(99, Math.round(real + (done.length < STEP_ORDER.length ? creep : 0)));
  const current = STEP_ORDER.find((s) => !done.includes(s));

  return (
    <section className="mx-auto max-w-xl px-4 py-12 text-center">
      <h2 className="text-3xl font-bold">{t.loading.title}</h2>
      <p className="mt-2 break-all text-lg text-slate-600">{domain}</p>
      <div
        className="mt-8"
        role="progressbar"
        aria-label={t.loading.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={current ? t.loading.steps[current] : undefined}
      >
        <Gauge value={pct} label={`${pct}%`} />
      </div>
      <ol className="mx-auto mt-8 max-w-sm space-y-3 text-left">
        {STEP_ORDER.map((s) => {
          const isDone = done.includes(s);
          const isCurrent = s === current;
          return (
            <li key={s} className={`flex items-center gap-3 text-lg ${isDone ? 'text-slate-900' : isCurrent ? 'font-semibold text-blue-800' : 'text-slate-400'}`}>
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center">
                {isDone ? (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-green-600 text-sm text-white">✓</span>
                ) : isCurrent ? (
                  <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-blue-200 border-t-blue-700" />
                ) : (
                  <span className="h-3 w-3 rounded-full bg-slate-300" />
                )}
              </span>
              {t.loading.steps[s]}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {current ? t.loading.steps[current] : ''}
      </p>
    </section>
  );
}
