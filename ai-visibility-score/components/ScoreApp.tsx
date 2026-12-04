'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientScanError, streamScan } from '@/lib/client';
import { isLang, messages, type Lang } from '@/lib/i18n';
import type { ScanErrorCode, ScanResult, StepId } from '@/lib/types';
import Hero from './Hero';
import Loading from './Loading';
import Results from './Results';

type View =
  | { name: 'idle'; error?: ScanErrorCode }
  | { name: 'loading'; domain: string; done: StepId[] }
  | { name: 'result'; result: ScanResult; signature: string | null }
  | { name: 'error'; code: ScanErrorCode };

const LANG_KEY = 'aivs-lang';
/** Inputs we can reject instantly without a server round trip. */
const INPUT_ERRORS: ScanErrorCode[] = ['invalid_url', 'blocked_address'];

export default function ScoreApp({ calendarUrl, privacyUrl, termsUrl }: { calendarUrl: string; privacyUrl: string; termsUrl: string }) {
  const [lang, setLang] = useState<Lang>('en');
  const [view, setView] = useState<View>({ name: 'idle' });
  const [lastInput, setLastInput] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const t = messages[lang];

  useEffect(() => {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (isLang(saved)) setLang(saved);
    else if (navigator.language?.toLowerCase().startsWith('es')) setLang('es');
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = messages[lang].meta.title;
  }, [lang]);

  const toggleLang = () => {
    const next: Lang = lang === 'en' ? 'es' : 'en';
    setLang(next);
    window.localStorage.setItem(LANG_KEY, next);
  };

  const scan = useCallback(async (input: string) => {
    setLastInput(input);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 45_000);
    const domain = input.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
    setView({ name: 'loading', domain, done: [] });
    window.scrollTo({ top: 0 });
    try {
      const { result, signature } = await streamScan(
        input,
        (step) => setView((v) => (v.name === 'loading' && !v.done.includes(step) ? { ...v, done: [...v.done, step] } : v)),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setView({ name: 'result', result, signature });
    } catch (err) {
      if (abortRef.current !== controller) return; // superseded by a newer scan
      const code = err instanceof ClientScanError ? err.code : 'server_error';
      setView(INPUT_ERRORS.includes(code) ? { name: 'idle', error: code } : { name: 'error', code });
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const reset = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setView({ name: 'idle' });
    setLastInput('');
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only-focusable absolute left-2 top-2 z-50 rounded bg-white px-4 py-2 font-semibold">
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <button type="button" onClick={reset} className="flex min-h-[48px] items-center gap-2 text-lg font-extrabold text-blue-900">
            <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-base text-white">
              AI
            </span>
            {t.brand}
          </button>
          <button
            type="button"
            onClick={toggleLang}
            lang={lang === 'en' ? 'es' : 'en'}
            className="min-h-[48px] rounded-lg border-2 border-slate-300 px-4 text-base font-semibold text-slate-800 hover:border-slate-500"
          >
            {t.langToggle}
          </button>
        </div>
      </header>

      <main id="main" className="flex-1">
        {view.name === 'idle' && (
          <Hero key={`hero-${lang}`} t={t} initial={lastInput} onScan={scan} error={view.error ? t.errors[view.error] : null} />
        )}
        {view.name === 'loading' && <Loading t={t} domain={view.domain} done={view.done} />}
        {view.name === 'result' && (
          <Results
            t={t}
            lang={lang}
            result={view.result}
            signature={view.signature}
            calendarUrl={calendarUrl}
            privacyUrl={privacyUrl}
            termsUrl={termsUrl}
            onReset={reset}
          />
        )}
        {view.name === 'error' && (
          <section role="alert" className="mx-auto max-w-xl px-4 py-16 text-center">
            <p aria-hidden="true" className="text-6xl">⚠️</p>
            <h2 className="mt-4 text-3xl font-bold">{t.errors.title}</h2>
            <p className="mt-3 text-lg text-slate-700">{t.errors[view.code]}</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              {view.code !== 'rate_limited' && (
                <button
                  type="button"
                  onClick={() => scan(lastInput)}
                  className="min-h-[60px] rounded-xl bg-blue-700 px-7 text-xl font-bold text-white hover:bg-blue-800"
                >
                  {t.errors.tryAgain}
                </button>
              )}
              <button
                type="button"
                onClick={reset}
                className="min-h-[60px] rounded-xl border-2 border-slate-300 bg-white px-7 text-xl font-semibold text-slate-800 hover:border-slate-500"
              >
                {t.again}
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-base text-slate-600">
        {t.footer}{' '}
        <a href="https://aileadfinders.com" className="font-semibold text-blue-800 underline">
          aileadfinders.com
        </a>
      </footer>
    </div>
  );
}
