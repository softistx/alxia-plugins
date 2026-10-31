import type { MockState } from '@nxgt/msw-graphql';
import type { RequestHandler } from 'msw';

/** A locale code, `en` or `fr` for the first plugins. */
export type Locale = string;

/** Where a menu item is shown in the host shell. */
export type MenuPlacement = 'side' | 'app-bar' | 'settings';

export interface PluginMenuItem {
	/** Unique within the plugin. */
	readonly id: string;
	/** A key in the plugin's own namespace, resolved by the host shell. */
	readonly labelKey: string;
	readonly icon: string;
	/** A path under the plugin's `base`. */
	readonly to: string;
	/** Hidden from viewers who lack it. */
	readonly permission?: string;
	readonly placement: MenuPlacement;
}

/**
 * What a plugin's UI package exports for a host to compose: menu entries,
 * translations under the plugin's namespace, and optionally the mocks that
 * make it run without an API. Composition is explicit, in the host's code.
 */
export interface UiPlugin {
	/** Also the i18n namespace the locales are merged under. */
	readonly name: string;
	readonly menu: ReadonlyArray<PluginMenuItem>;
	readonly locales: Readonly<Record<Locale, Readonly<Record<string, unknown>>>>;
	/**
	 * Absent from a UI package's main entry, which stays free of `msw`: the
	 * package ships its mocks on a `./mocks` subpath and the host adds them
	 * (`{ ...notificationsUi, mocks }`) where it mocks the API.
	 */
	readonly mocks?: {
		readonly handlers: ReadonlyArray<RequestHandler>;
		/** Fills the mock state the host's handlers share. */
		readonly seed?: (db: MockState) => void;
	};
}

/** Declares a plugin; returns it unchanged, so its literal type is kept. */
export function defineUiPlugin<const P extends UiPlugin>(plugin: P): P {
	return plugin;
}

/** The menu items of `plugins` at `placement` the viewer may see, in plugin order. */
export function menuFor(
	plugins: ReadonlyArray<UiPlugin>,
	placement: MenuPlacement,
	permissions: ReadonlySet<string>,
): PluginMenuItem[] {
	return plugins.flatMap((plugin) =>
		plugin.menu.filter(
			(item) =>
				item.placement === placement &&
				(item.permission === undefined || permissions.has(item.permission)),
		),
	);
}
