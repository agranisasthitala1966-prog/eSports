import { SportEvent } from '../types';
import { INITIAL_EVENTS } from '../constants/initialData';
import {
  isClubAllowedForEvent0,
  parseHeightToInches,
  normalizeGender,
  isDirectEvent,
  getAdditionalEventsForCandidate,
} from './eventEligibilityCore';

export {
  isClubAllowedForEvent0,
  parseHeightToInches,
  normalizeGender,
  isDirectEvent,
  getAdditionalEventsForCandidate,
};

/**
 * Checks whether the given (Height, Gender) combination exists in the event master table.
 * For example, (ALL, BOYS) or (4`-2``, ALL) or (3`-8``, BOYS) do NOT exist in standard master events.
 */
export function hasExactMasterCombination(
  candidateHeight: string,
  candidateGender: string,
  masterEvents: SportEvent[] = INITIAL_EVENTS
): boolean {
  const normCandGender = normalizeGender(candidateGender);
  const candHeightClean = (candidateHeight || '').trim().toUpperCase();
  const isCandHeightSelected = candHeightClean !== '' && candHeightClean !== 'ALL';
  const isCandGenderSelected = normCandGender !== 'ALL';
  const candInches = isCandHeightSelected ? parseHeightToInches(candidateHeight) : 0;

  return masterEvents.some((e) => {
    const eNormGender = normalizeGender(e.Gender);
    const eCleanHeight = (e.Height || '').trim().toUpperCase();
    const eHeightSelected = eCleanHeight !== '' && eCleanHeight !== 'ALL';
    const eGenderSelected = eNormGender !== 'ALL';

    if (isCandGenderSelected !== eGenderSelected) return false;
    if (isCandHeightSelected !== eHeightSelected) return false;
    if (isCandGenderSelected && eNormGender !== normCandGender) return false;
    if (isCandHeightSelected && parseHeightToInches(e.Height) !== candInches) return false;
    return true;
  });
}

/**
 * Returns eligible events for candidate edit windows (CandidateEditModal & CandidateList inline edit)
 * where the selected (Height, Gender) combination must exactly match an entry in the event master table.
 * When Height=ALL & Gender=BOYS/GIRLS/CHILDRENS, or Height=4'-2" & Gender=ALL, returns [].
 */
export function getEligibleEventsForEdit(
  candidateHeight: string,
  candidateGender: string,
  masterEvents: SportEvent[] = INITIAL_EVENTS
): SportEvent[] {
  const normCandGender = normalizeGender(candidateGender);
  const candHeightClean = (candidateHeight || '').trim().toUpperCase();
  const isCandHeightSelected = candHeightClean !== '' && candHeightClean !== 'ALL';
  const isCandGenderSelected = normCandGender !== 'ALL';

  if (!hasExactMasterCombination(candidateHeight, candidateGender, masterEvents)) {
    return [];
  }

  if (!isCandHeightSelected && !isCandGenderSelected) {
    return masterEvents.filter((evt) => isDirectEvent(evt));
  }

  const candInches = isCandHeightSelected ? parseHeightToInches(candidateHeight) : 0;

  return masterEvents
    .filter((evt) => {
      if (isDirectEvent(evt)) return true;

      const evtNormGender = normalizeGender(evt.Gender);
      if (isCandGenderSelected && evtNormGender !== normCandGender) {
        return false;
      }

      if (isCandHeightSelected && (evt.Height || '').trim().toUpperCase() !== 'ALL') {
        const eventInches = parseHeightToInches(evt.Height);
        if (eventInches < candInches) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => {
      const aDirect = isDirectEvent(a);
      const bDirect = isDirectEvent(b);
      if (aDirect && !bDirect) return 1;
      if (!aDirect && bDirect) return -1;
      const hA = parseHeightToInches(a.Height);
      const hB = parseHeightToInches(b.Height);
      if (hA !== hB) return hA - hB;
      return Number(a.Evt_No) - Number(b.Evt_No);
    });
}

/**
 * Validates whether an event card is enabled for a candidate:
 * - Direct event card selection logic remains unchanged when BOTH height & gender are ALL (Auto).
 * - Whenever at least one of Height or Gender is selected, the combination (Height, Gender)
 *   must exactly match the event master table; otherwise NO event card is enabled (including Event #15).
 * - Once matched, same-gender events at the selected or higher height (+ Event #15 ALL/ALL) are enabled.
 * - Event #0 is always disabled when club is not in Sasthitala Agrani / Agrani / SA / Sasthitala.
 */
export function isEventCardEnabled(
  event: SportEvent,
  candidateGender: string,
  candidateHeight: string,
  candidateClub?: string | null,
  masterEvents: SportEvent[] = INITIAL_EVENTS
): { enabled: boolean; reason?: string } {
  // Always disable event no 0 thumbnail where club name not in Sasthitala Agrani or Agrani or SA or Sasthitala
  if (Number(event.Evt_No) === 0) {
    if (!isClubAllowedForEvent0(candidateClub)) {
      return {
        enabled: false,
        reason: 'Event #0 is restricted to Sasthitala Agrani, Agrani, SA, or Sasthitala club members only.',
      };
    }
  }

  const normCandGender = normalizeGender(candidateGender);
  const candHeightClean = (candidateHeight || '').trim().toUpperCase();
  const isCandHeightSelected = candHeightClean !== '' && candHeightClean !== 'ALL';
  const isCandGenderSelected = normCandGender !== 'ALL';

  // Direct event card selection logic remains unchanged i.e. without selecting height & gender from Combo value
  if (!isCandHeightSelected && !isCandGenderSelected) {
    return { enabled: true };
  }

  // Require the selected (Height, Gender) combo pair to match an event in the event master table
  if (!hasExactMasterCombination(candidateHeight, candidateGender, masterEvents)) {
    return {
      enabled: false,
      reason: `Selected Height (${candidateHeight || 'ALL'}) and Gender (${candidateGender || 'ALL'}) combination does not match any event in event master.`,
    };
  }

  // Event where BOTH height and gender is "ALL" in event master is active once combination is valid
  if (isDirectEvent(event)) {
    return { enabled: true };
  }

  const candInches = isCandHeightSelected ? parseHeightToInches(candidateHeight) : 0;
  const normEvtGender = normalizeGender(event.Gender);

  if (isCandGenderSelected && normEvtGender !== normCandGender) {
    return {
      enabled: false,
      reason: `Event is for ${event.Gender}, while selected category is ${candidateGender}`,
    };
  }

  // Check height: lower event cards are disabled (only same and higher height events enabled)
  if (isCandHeightSelected && event.Height?.trim().toUpperCase() !== 'ALL') {
    const evtInches = parseHeightToInches(event.Height);
    if (evtInches < candInches) {
      return {
        enabled: false,
        reason: `Lower event card (${event.Height} < ${candidateHeight}) disabled under ${event.Gender} category.`,
      };
    }
  }

  return { enabled: true };
}

