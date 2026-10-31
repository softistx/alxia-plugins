import { type MockState, mockState } from '@nxgt/msw-graphql';
import { resetStore } from './data';
import { createHandlers } from './handlers';

export {
	resetStore,
	seedNotifications,
	seedPreferences,
	storeOf,
} from './data';
export {
	createHandlers,
	type MockHandlersOptions,
	VALID_UNSUBSCRIBE_TOKEN,
} from './handlers';

/**
 * The plugin's `mocks`, for a `UiPlugin`: handlers on any `/graphql` endpoint
 * over the default `mockState`, and a seed that resets the data in the `db` the
 * host seeds. Add them with `{ ...notificationsUi, mocks }`.
 *
 * `mocks` assumes the default `mockState`. For any other `db`, build the
 * handlers with `createHandlers({ state })` and seed that same `db`.
 */
export const mocks = {
	handlers: createHandlers(),
	seed: (db: MockState = mockState) => resetStore(db),
};
