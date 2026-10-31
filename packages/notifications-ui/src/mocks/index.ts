import type { MockState } from '@nxgt/msw-graphql';
import { resetStore } from './data';
import { handlers } from './handlers';

export { resetStore, seedNotifications, seedPreferences, store } from './data';
export { handlers, VALID_UNSUBSCRIBE_TOKEN } from './handlers';

/** The plugin's `mocks`: handlers plus a seed that resets the store. */
export const mocks = {
	handlers,
	seed: (_db: MockState) => resetStore(),
};
