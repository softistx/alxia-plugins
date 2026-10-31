import type { Texts } from './texts';

export type Params = Readonly<Record<string, string | number | boolean | null>>;

/** `{{name}}` replaced by the param's text; a missing or null param is an empty string. */
export function interpolate(text: string, params: Params): string {
	return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, name: string) => {
		const value = params[name];
		return value === null || value === undefined ? '' : String(value);
	});
}

/** The locales to try for `fr-CA`: `fr-CA`, `fr`, then `en`. */
export function localeChain(locale: string): readonly string[] {
	const chain = [locale];
	const base = locale.split('-')[0];
	if (base && base !== locale) chain.push(base);
	if (!chain.includes('en')) chain.push('en');
	return chain;
}

/** The text of `key` in the first locale of the chain that has it. */
export function lookup(
	texts: Texts,
	locale: string,
	key: string,
): string | undefined {
	for (const candidate of localeChain(locale)) {
		const text = texts[candidate]?.[key];
		if (text !== undefined) return text;
	}
	return undefined;
}

export interface Rendered {
	readonly title: string;
	readonly body: string | null;
}

/**
 * Renders a template in a locale. `undefined` when the template has no title
 * in any locale of the chain: the caller falls back to the stored text.
 */
export function renderTemplate(
	texts: Texts,
	locale: string,
	templateKey: string,
	params: Params,
): Rendered | undefined {
	const title = lookup(texts, locale, `${templateKey}.title`);
	if (title === undefined) return undefined;
	const body = lookup(texts, locale, `${templateKey}.body`);
	const rendered = body === undefined ? null : interpolate(body, params);
	return {
		title: interpolate(title, params),
		body: rendered === '' ? null : rendered,
	};
}
