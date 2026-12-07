// Its own module: state.ts cannot import onboarding, whose completeOnboarding writes settings.

import { DEFAULT_HARNESS, isOfferedHarness, type HarnessId } from '@studio/events';
import { chosenHarness, pinnedHarness } from '../onboarding/state.js';
import { settingsHarness } from './state.js';

export function resolvedHarness(): HarnessId {
  return pinnedHarness() ?? [settingsHarness(), chosenHarness()].find(isOfferedHarness) ?? DEFAULT_HARNESS;
}
