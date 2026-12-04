'use client';
import { useId, useState } from 'react';
import type { Messages } from '@/lib/i18n';

export default function Hero({
  t,
  initial,
  onScan,
  error,
}: {
  t: Messages;
  initial: string;
  onScan: (url: string) => void;
  error?: string | null;
}) {
  const [value, setValue] = useState(initial);
  const inputId = useId();
  const noteId = useId();
  const errId = useId();
  return (
    <section className="mx-auto max-w-2xl px-4 pb-12 pt-10 text-center sm:pt-16">
      <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-6xl">{t.hero.headline}</h1>
      <p className="mx-auto mt-4 max-w-xl text-lg text-slate-700 sm:text-xl">{t.hero.sub}</p>
      <form
        className="mt-8 flex flex-col gap-3 sm:flex-row"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onScan(value.trim());
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {t.hero.inputLabel}
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={300}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t.hero.placeholder}
          aria-describedby={error ? `${errId} ${noteId}` : noteId}
          aria-invalid={error ? true : undefined}
          className="min-h-[60px] w-full flex-1 rounded-xl border-2 border-slate-300 bg-white px-5 text-xl text-slate-900 placeholder:text-slate-500 focus:border-blue-700"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="min-h-[60px] rounded-xl bg-blue-700 px-7 text-xl font-bold text-white shadow-md transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t.hero.button}
        </button>
      </form>
      {error && (
        <p id={errId} role="alert" className="mt-3 text-left text-base font-semibold text-red-700 sm:text-center">
          {error}
        </p>
      )}
      <p id={noteId} className="mt-3 text-base font-medium text-slate-600">
        {t.hero.note}
      </p>
      <p className="mt-8 text-sm text-slate-500">{t.hero.engines}</p>
    </section>
  );
}
