'use client';
import { useId, useState } from 'react';
import type { Lang, Messages } from '@/lib/i18n';
import type { ScanResult } from '@/lib/types';

type Field = 'name' | 'email' | 'phone' | 'phoneForSms';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const phoneOk = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length >= 10 && d.length <= 15;
};

export default function LeadForm({
  t,
  lang,
  result,
  signature,
  privacyUrl,
  termsUrl,
}: {
  t: Messages;
  lang: Lang;
  result: ScanResult;
  signature: string | null;
  privacyUrl: string;
  termsUrl: string;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sms, setSms] = useState(false);
  const [honey, setHoney] = useState('');
  const [errors, setErrors] = useState<Field[]>([]);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const id = useId();

  const validate = (): Field[] => {
    const e: Field[] = [];
    if (!name.trim()) e.push('name');
    if (!EMAIL_RE.test(email.trim())) e.push('email');
    if (phone.trim() && !phoneOk(phone)) e.push('phone');
    if (sms && !phone.trim()) e.push('phoneForSms');
    return e;
  };

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (e.length) {
      const first = e[0] === 'phoneForSms' ? 'phone' : e[0];
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    setState('sending');
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, phone, sms_consent: sms, language: lang, website: honey, result, signature }),
      });
      if (res.status === 422) {
        const data = await res.json().catch(() => ({}));
        setErrors((data.fields as Field[]) || []);
        setState('idle');
        return;
      }
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  }

  if (state === 'done') {
    return (
      <div role="status" className="rounded-2xl bg-green-50 p-6 text-center text-xl font-semibold text-green-900 ring-1 ring-green-300">
        ✓ {t.lead.success}
      </div>
    );
  }

  const err = (f: Field) => errors.includes(f);
  const inputCls = (bad: boolean) =>
    `mt-1 block min-h-[56px] w-full rounded-xl border-2 bg-white px-4 text-lg ${bad ? 'border-red-600' : 'border-slate-300'} focus:border-blue-700`;
  const phoneErr = err('phone') ? t.lead.errors.phone : err('phoneForSms') ? t.lead.errors.phoneForSms : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`} className="text-2xl font-bold">
          {t.lead.title}
        </h2>
        <p className="mt-1 text-slate-700">{t.lead.sub}</p>
      </div>

      <div>
        <label htmlFor={`${id}-name`} className="font-semibold">
          {t.lead.name}
        </label>
        <input
          id={`${id}-name`}
          autoComplete="name"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={err('name') || undefined}
          aria-describedby={err('name') ? `${id}-name-err` : undefined}
          className={inputCls(err('name'))}
        />
        {err('name') && (
          <p id={`${id}-name-err`} className="mt-1 font-medium text-red-700">
            {t.lead.errors.name}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={`${id}-email`} className="font-semibold">
          {t.lead.email}
        </label>
        <input
          id={`${id}-email`}
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          maxLength={254}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={err('email') || undefined}
          aria-describedby={err('email') ? `${id}-email-err` : undefined}
          className={inputCls(err('email'))}
        />
        {err('email') && (
          <p id={`${id}-email-err`} className="mt-1 font-medium text-red-700">
            {t.lead.errors.email}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={`${id}-phone`} className="font-semibold">
          {t.lead.phone} <span className="font-normal text-slate-600">{t.lead.optional}</span>
        </label>
        <input
          id={`${id}-phone`}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={phone}
          maxLength={25}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={!!phoneErr || undefined}
          aria-describedby={phoneErr ? `${id}-phone-err` : undefined}
          className={inputCls(!!phoneErr)}
        />
        {phoneErr && (
          <p id={`${id}-phone-err`} className="mt-1 font-medium text-red-700">
            {phoneErr}
          </p>
        )}
      </div>

      {/* Honeypot: hidden from people and screen readers */}
      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Website</label>
        <input id={`${id}-website`} tabIndex={-1} autoComplete="off" value={honey} onChange={(e) => setHoney(e.target.value)} />
      </div>

      <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <input
          id={`${id}-sms`}
          type="checkbox"
          checked={sms}
          onChange={(e) => setSms(e.target.checked)}
          className="mt-1 h-6 w-6 shrink-0 accent-blue-700"
        />
        <label htmlFor={`${id}-sms`} className="text-sm leading-relaxed text-slate-700">
          {t.lead.smsConsent}{' '}
          <a href={privacyUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-800 underline">
            {t.lead.privacy}
          </a>{' '}
          ·{' '}
          <a href={termsUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-800 underline">
            {t.lead.terms}
          </a>
        </label>
      </div>

      <button
        type="submit"
        disabled={state === 'sending'}
        className="min-h-[60px] w-full rounded-xl bg-slate-900 px-6 text-xl font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
      >
        {state === 'sending' ? t.lead.sending : t.lead.submit}
      </button>
      {state === 'error' && (
        <p role="alert" className="font-semibold text-red-700">
          {t.lead.error}
        </p>
      )}
    </form>
  );
}
