'use client';
import { useEffect, useRef, useState } from 'react';
import { format, type Lang, type Messages } from '@/lib/i18n';
import type { ScanResult } from '@/lib/types';
import CheckItem from './CheckItem';
import Gauge, { BAND_STYLES } from './Gauge';
import LeadForm from './LeadForm';

function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function CtaButton({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[60px] w-full items-center justify-center rounded-xl bg-blue-700 px-6 text-center text-xl font-bold text-white shadow-md transition hover:bg-blue-800 sm:w-auto"
    >
      {label} →
    </a>
  );
}

export default function Results({
  t,
  lang,
  result,
  signature,
  calendarUrl,
  privacyUrl,
  termsUrl,
  onReset,
}: {
  t: Messages;
  lang: Lang;
  result: ScanResult;
  signature: string | null;
  calendarUrl: string;
  privacyUrl: string;
  termsUrl: string;
  onReset: () => void;
}) {
  const shown = useCountUp(result.score);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const band = t.results.bands[result.band];
  const style = BAND_STYLES[result.band];

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const cta = (() => {
    try {
      const u = new URL(calendarUrl);
      u.searchParams.set('utm_source', 'ai-visibility-score');
      u.searchParams.set('utm_medium', 'lead-magnet');
      u.searchParams.set('utm_campaign', `band-${result.band}`);
      return u.toString();
    } catch {
      return calendarUrl;
    }
  })();

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:py-12">
      <p className="sr-only" aria-live="polite" role="status">
        {format(t.results.announce, { score: result.score, band: band.label })}
      </p>

      {/* Score */}
      <section className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200 sm:p-10">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-medium text-slate-700 focus:outline-none focus-visible:outline-none">
          {t.results.scoreFor} <span className="block break-words font-bold text-slate-900">{result.domain}</span>
        </h2>
        <div className="mt-4">
          <Gauge value={shown} band={result.band} label={String(shown)} sublabel={t.results.outOf} />
        </div>
        <p className={`mt-5 inline-block rounded-full px-5 py-2 text-xl font-bold ring-2 ${style.badge}`}>{band.label}</p>
        <p className="mx-auto mt-4 max-w-lg text-lg text-slate-700">{band.summary}</p>
      </section>

      {/* Top 3 fixes */}
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8" aria-labelledby="fixes-title">
        <h2 id="fixes-title" className="text-2xl font-bold">
          {t.results.topFixesTitle}
        </h2>
        {result.topFixes.length ? (
          <>
            <p className="mt-1 text-slate-700">{t.results.topFixesSub}</p>
            <ol className="mt-5 space-y-4">
              {result.topFixes.map((f, i) => (
                <li key={f.id} className="flex gap-4 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
                  <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xl font-extrabold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-lg font-bold">{t.checks[f.id]?.label ?? f.label}</p>
                    <p className="mt-1 text-slate-800">{t.checks[f.id]?.fix ?? f.fix}</p>
                    <p className="mt-1 text-base font-semibold text-amber-800">
                      {t.results.worth} +{f.points} {t.results.points}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="mt-2 text-lg text-slate-700">{t.results.noFixes}</p>
        )}
        <div className="mt-6">
          <CtaButton href={cta} label={t.cta.button} />
        </div>
      </section>

      {/* Category cards with every check */}
      <section className="space-y-4" aria-label={t.results.showChecks}>
        {result.categories.map((cat) => {
          const pct = cat.points ? Math.round((cat.earned / cat.points) * 100) : 0;
          const checks = result.checks.filter((c) => c.category === cat.id);
          return (
            <details key={cat.id} open className="group rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
              <summary className="flex min-h-[64px] cursor-pointer items-center gap-4 rounded-3xl p-5 sm:p-6">
                <div className="min-w-0 flex-1">
                  <h3 className="text-xl font-bold">{t.results.categories[cat.id]}</h3>
                  <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: pct >= 75 ? '#16a34a' : pct >= 50 ? '#d97706' : '#dc2626' }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-2xl font-extrabold tabular-nums">
                  {cat.earned}
                  <span className="text-lg font-semibold text-slate-500">/{cat.points}</span>
                  <span className="sr-only"> {t.results.points}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-slate-500 transition group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <ul className="px-5 pb-2 sm:px-6">
                {checks.map((c) => (
                  <CheckItem key={c.id} check={c} t={t} />
                ))}
              </ul>
            </details>
          );
        })}
      </section>

      {/* Lead form */}
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <LeadForm t={t} lang={lang} result={result} signature={signature} privacyUrl={privacyUrl} termsUrl={termsUrl} />
      </section>

      {/* CTA */}
      <section className="rounded-3xl bg-blue-900 p-6 text-center text-white sm:p-10">
        <h2 className="text-2xl font-bold sm:text-3xl">{t.cta.title}</h2>
        <p className="mx-auto mt-2 max-w-md text-lg text-blue-100">{t.cta.sub}</p>
        <a
          href={cta}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex min-h-[60px] w-full items-center justify-center rounded-xl bg-white px-8 text-xl font-bold text-blue-900 shadow transition hover:bg-blue-50 sm:w-auto"
        >
          {t.cta.button} →
        </a>
      </section>

      <div className="text-center">
        <button
          type="button"
          onClick={onReset}
          className="min-h-[56px] rounded-xl border-2 border-slate-300 bg-white px-6 text-lg font-semibold text-slate-800 hover:border-slate-500"
        >
          ↺ {t.again}
        </button>
      </div>
    </div>
  );
}
