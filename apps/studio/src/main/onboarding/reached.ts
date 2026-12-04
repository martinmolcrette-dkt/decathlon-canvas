import { hasAccountRecord, hasOnlookSession } from '../cloud/access.js';
import { readOnboardingState } from './state.js';

// A guided first run waits at onboarding, and a cloud build waits for its account (ONL-3438).
export function hasReachedProduct(): boolean {
  return hasOnlookSession() && hasAccountRecord() && readOnboardingState().hasOnboarded;
}
