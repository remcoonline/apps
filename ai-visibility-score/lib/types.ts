import type { BandId, CategoryId, CheckId, ScanErrorCode, StepId } from './i18n';

export type { BandId, CategoryId, CheckId, ScanErrorCode, StepId };

export type CheckStatus = 'pass' | 'fail' | 'unknown';

export interface CheckResult {
  id: CheckId;
  category: CategoryId;
  label: string;
  points: number;
  earned: number;
  status: CheckStatus;
  evidence: string;
  fix: string;
}

export interface CategoryScore {
  id: CategoryId;
  label: string;
  points: number;
  earned: number;
}

/** A fetched file (robots.txt, llms.txt, sitemap.xml). status null = network error/timeout. */
export interface FetchedResource {
  url: string;
  status: number | null;
  body: string | null;
  error?: string;
}

export interface ScanInputs {
  /** Final homepage URL after redirects. */
  finalUrl: string;
  html: string;
  robots: FetchedResource;
  llms: FetchedResource;
  sitemap: FetchedResource;
}

export interface TopFix {
  id: CheckId;
  label: string;
  fix: string;
  points: number;
}

export interface ScanResult {
  domain: string;
  url: string;
  score: number;
  band: BandId;
  bandLabel: string;
  categories: CategoryScore[];
  checks: CheckResult[];
  topFixes: TopFix[];
  scannedAt: string;
}

/** What /api/scan returns once finished. `signature` lets /api/lead trust the score. */
export interface SignedScan {
  result: ScanResult;
  signature: string | null;
}

export type ScanStreamEvent =
  | { type: 'step'; step: StepId; done: number; total: number }
  | { type: 'result'; result: ScanResult; signature: string | null }
  | { type: 'error'; code: ScanErrorCode };
