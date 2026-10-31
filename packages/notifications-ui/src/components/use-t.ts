import { useMaterialTranslation } from '@nxgt/material/i18n';
import { fallbacks, type TextKey } from '../locales';

/** The plugin's namespace in the host's i18n (`UiPlugin.name`). */
export const NAMESPACE = 'notifications';

/**
 * Translates a key of the plugin's own texts. The host merges the locales
 * under `notifications` into the `I18nProvider`'s resources; without one the
 * English text is shown.
 */
export function useT() {
	const { t } = useMaterialTranslation();
	return (key: TextKey, values?: Record<string, string | number>): string =>
		(t as (key: string, fallback: string, values?: object) => string)(
			`${NAMESPACE}.${key}`,
			fallbacks[key] ?? key,
			values,
		);
}
