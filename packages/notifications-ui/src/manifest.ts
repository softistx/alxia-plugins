import { defineUiPlugin } from '@softistx/plugin-kit';
import { en, fr } from './locales';
import { mocks } from './mocks';

/**
 * The notifications plugin as a host composes it:
 * `plugins = [notificationsUi]` in the shell, `mergeLocales` for its texts
 * (namespace `notifications`) and `mergeMockHandlers` / `seedMocks` for its mocks.
 */
export const notificationsUi = defineUiPlugin({
	name: 'notifications',
	menu: [
		{
			id: 'feed',
			labelKey: 'menu.feed',
			icon: 'bell',
			to: 'feed',
			permission: 'notifications:read',
			placement: 'side',
		},
		{
			id: 'preferences',
			labelKey: 'menu.preferences',
			icon: 'sliders',
			to: 'preferences',
			permission: 'notifications:read',
			placement: 'settings',
		},
	],
	locales: { en, fr },
	mocks,
});
