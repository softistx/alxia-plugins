import { type RouteConfigEntry, route } from '@react-router/dev/routes';
import {
	type PluginRouteOptions,
	pluginRoute,
} from '@softistx/plugin-kit/routes';

const PACKAGE = '@softistx/notifications-ui';

export interface NotificationsRoutesOptions extends PluginRouteOptions {
	/** The path the plugin is mounted at, relative to its parent route: `notifications`. */
	readonly base: string;
}

/**
 * The signed-in routes, for the host's `routes.ts`, inside its authenticated
 * layout: `<base>/feed`, `<base>/preferences` and `<base>/bell` (the resource
 * route `NotificationsBell` reads).
 *
 * ```ts
 * route('organizations/:slug', 'routes/organization/layout.tsx', [
 *   ...notificationsRoutes({ base: 'notifications' }),
 * ])
 * ```
 */
export function notificationsRoutes({
	base,
	...options
}: NotificationsRoutesOptions): RouteConfigEntry[] {
	const file = (name: string) =>
		pluginRoute(`${PACKAGE}/routes/${name}`, options);
	return [
		route(`${base}/feed`, file('feed')),
		route(`${base}/preferences`, file('preferences')),
		route(`${base}/bell`, file('bell')),
	];
}

/**
 * The public routes, outside any layout that needs a session: the one-click
 * unsubscribe page the link in a mail opens, `<base>/unsubscribe?token=…`.
 */
export function notificationsPublicRoutes({
	base,
	...options
}: NotificationsRoutesOptions): RouteConfigEntry[] {
	return [
		route(
			`${base}/unsubscribe`,
			pluginRoute(`${PACKAGE}/routes/unsubscribe`, options),
		),
	];
}
