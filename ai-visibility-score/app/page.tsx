import ScoreApp from '@/components/ScoreApp';

// Read CALENDAR_URL / PRIVACY_URL / TERMS_URL at request time, not build time.
export const dynamic = 'force-dynamic';

function safeUrl(value: string | undefined, fallback: string): string {
  try {
    const u = new URL(value || fallback);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : fallback;
  } catch {
    return fallback;
  }
}

export default function Page() {
  return (
    <ScoreApp
      calendarUrl={safeUrl(process.env.CALENDAR_URL, 'https://aileadfinders.com')}
      privacyUrl={safeUrl(process.env.PRIVACY_URL, 'https://aileadfinders.com/privacy-policy')}
      termsUrl={safeUrl(process.env.TERMS_URL, 'https://aileadfinders.com/terms')}
    />
  );
}
