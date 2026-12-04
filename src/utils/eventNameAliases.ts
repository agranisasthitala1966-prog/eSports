import { BroadJumpRecordInfo } from '../types';
import { normalizeGender, parseHeightToInches } from './eventEligibilityCore';

const KANAMACHHI_NAMES = ['KANAMACHHI', 'KANAMACHI', 'কানামাছি'] as const;
const BROAD_JUMP_NAMES = ['BROAD JUMP', 'LONG JUMP', 'লং জাম্প'] as const;

export function normalizeEventNameForComparison(name?: string | null): string {
  return String(name || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * Checks whether an event name (or title text containing it) belongs to the
 * Kanamachhi equivalence group: "KANAMACHHI", "KANAMACHI", "কানামাছি".
 */
export function isKanamachhiEventName(name?: string | null): boolean {
  const norm = normalizeEventNameForComparison(name);
  if (!norm) return false;
  const compact = norm.replace(/\s+/g, '');
  return KANAMACHHI_NAMES.some(
    (alias) => norm.includes(alias) || compact.includes(alias.replace(/\s+/g, ''))
  );
}

/**
 * Checks whether an event name (or title text containing it) belongs to the
 * Broad Jump / Long Jump equivalence group: "Broad Jump", "Long Jump", "লং জাম্প".
 */
export function isBroadJumpEventName(name?: string | null): boolean {
  const norm = normalizeEventNameForComparison(name);
  if (!norm) return false;
  const compact = norm.replace(/\s+/g, '');
  return (
    BROAD_JUMP_NAMES.some((alias) => norm.includes(alias)) ||
    compact.includes('লংজাম্প')
  );
}

/**
 * Returns a canonical group key so equivalent event names produce the exact same key:
 * - "KANAMACHHI" / "KANAMACHI" / "কানামাছি" -> "KANAMACHHI"
 * - "Broad Jump" / "Long Jump" / "লং জাম্প" -> "BROAD JUMP"
 */
export function getCanonicalEventGroupKey(name?: string | null): string {
  if (isKanamachhiEventName(name)) return 'KANAMACHHI';
  if (isBroadJumpEventName(name)) return 'BROAD JUMP';
  return normalizeEventNameForComparison(name);
}

/**
 * Treats equivalent event names as identical across comparisons.
 */
export function areEquivalentEventNames(a?: string | null, b?: string | null): boolean {
  const keyA = getCanonicalEventGroupKey(a);
  const keyB = getCanonicalEventGroupKey(b);
  return Boolean(keyA) && keyA === keyB;
}

/**
 * Looks up the previous year's jump benchmark record for any event in the
 * Broad Jump / Long Jump / "লং জাম্প" equivalence group.
 * Checks by Evt_No first, then falls back to matching Gender + Height among saved benchmark records.
 */
export function findBroadJumpPreviousRecord(
  event?: { Evt_No?: number | string; Evt_Name?: string; Height?: string; Gender?: string } | null,
  records?: Record<number, BroadJumpRecordInfo> | null
): BroadJumpRecordInfo | null {
  if (!event || !records || !isBroadJumpEventName(event.Evt_Name)) {
    return null;
  }

  const evtNo = Number(event.Evt_No);
  if (!Number.isNaN(evtNo) && records[evtNo]) {
    const direct = records[evtNo];
    if (!direct.eventName || isBroadJumpEventName(direct.eventName)) {
      return direct;
    }
  }

  const evtGender = normalizeGender(event.Gender || '');
  const evtHeightClean = String(event.Height || '').trim().toUpperCase();
  const evtHeightInches = evtHeightClean && evtHeightClean !== 'ALL'
    ? parseHeightToInches(event.Height || '')
    : 0;

  const entries = Object.values(records);
  const matchedByCategory = entries.find((rec) => {
    if (!rec) return false;
    if (rec.eventName && !isBroadJumpEventName(rec.eventName)) return false;

    const recGender = normalizeGender(rec.gender || '');
    if (evtGender && recGender && evtGender !== recGender) return false;

    const recHeightClean = String(rec.height || '').trim().toUpperCase();
    if (evtHeightClean === 'ALL' && recHeightClean === 'ALL') return true;
    const recInches = parseHeightToInches(rec.height || '');
    if (evtHeightInches > 0 && recInches > 0) {
      return evtHeightInches === recInches;
    }
    return evtHeightClean === recHeightClean;
  });

  return matchedByCategory || null;
}
