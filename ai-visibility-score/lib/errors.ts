import type { ScanErrorCode } from './i18n';

/** An expected, user-explainable failure. `code` maps to a friendly message in lib/i18n.ts. */
export class ScanError extends Error {
  constructor(
    public code: ScanErrorCode,
    message?: string,
  ) {
    super(message || code);
    this.name = 'ScanError';
  }
}
