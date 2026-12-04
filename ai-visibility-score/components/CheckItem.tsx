import type { Messages } from '@/lib/i18n';
import type { CheckResult } from '@/lib/types';

const STATUS_STYLE = {
  pass: { icon: '✓', cls: 'bg-green-100 text-green-900 ring-green-300' },
  fail: { icon: '✕', cls: 'bg-red-100 text-red-900 ring-red-300' },
  unknown: { icon: '?', cls: 'bg-slate-100 text-slate-800 ring-slate-300' },
} as const;

export default function CheckItem({ check, t }: { check: CheckResult; t: Messages }) {
  const s = STATUS_STYLE[check.status];
  const text = t.checks[check.id] ?? { label: check.label, fix: check.fix };
  return (
    <li className="border-t border-slate-200 py-4 first:border-t-0">
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold ring-1 ${s.cls}`}>
          <span aria-hidden="true">{s.icon}</span>
          {t.results.status[check.status]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{text.label}</p>
          <p className="mt-1 break-words text-base text-slate-600">
            <span className="font-medium text-slate-700">{t.results.evidence}: </span>
            {check.evidence}
          </p>
          {check.status === 'fail' && (
            <p className="mt-1 text-base text-slate-800">
              <span className="font-medium">{t.results.howToFix}: </span>
              {text.fix}
            </p>
          )}
        </div>
        <span className="shrink-0 text-base font-semibold tabular-nums text-slate-700">
          {check.earned}/{check.points}
          <span className="sr-only"> {t.results.points}</span>
        </span>
      </div>
    </li>
  );
}
