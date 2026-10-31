/**
 * The Maizzle project that builds the plugin's base e-mails. It runs at our
 * build, never in a host's: `scripts/build-mail.ts` runs `maizzle build` here
 * and the package ships what it wrote in `../mails/`, read at run time by
 * `@nxgt/mail/renderer`.
 *
 * The brand is a placeholder (`{{ brand }}`), filled at send time with the
 * host's `brand` option. `{{ unsubscribeUrl }}` is the signed one-click link.
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { MaizzleConfig } from '@maizzle/framework';
import { defineMailConfig, productionConfig } from '@nxgt/mail-config';
import { i18n } from '@nxgt/mail-i18n';
import { ui, uiCatalogues } from '@nxgt/mail-ui';

/** `en` first: the fallback locale every other catalogue is checked against. */
const locales = readdirSync(
	fileURLToPath(new URL('./locales/', import.meta.url)),
)
	.filter((file) => file.endsWith('.json'))
	.map((file) => file.slice(0, -'.json'.length))
	.sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)));

const config: MaizzleConfig = productionConfig(
	defineMailConfig({
		plugins: [
			ui({ brand: { name: '{{ brand }}' } }),
			i18n({
				locales,
				fallbackLocale: 'en',
				catalogues: [uiCatalogues],
			}),
		],
		output: { path: '../mails' },
	}),
);

export default config;
