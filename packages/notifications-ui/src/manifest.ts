import { defineUiPlugin } from '@softistx/plugin-kit';
import { en, fr } from './locales';

/**
 * The notifications plugin as a host composes it:
 * `plugins = [notificationsUi]` in the shell, `mergeLocales` for its texts
 * (namespace `notifications`). It carries no mocks, so this entry stays free of
 * `msw`: `{ ...notificationsUi, mocks }` adds them from `./mocks`.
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
});
