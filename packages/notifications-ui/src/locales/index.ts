import en from './en.json';
import fr from './fr.json';

export { en, fr };

type Tree = { readonly [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
	const flat: Record<string, string> = {};
	for (const [key, value] of Object.entries(tree)) {
		if (typeof value === 'string') flat[`${prefix}${key}`] = value;
		else Object.assign(flat, flatten(value, `${prefix}${key}.`));
	}
	return flat;
}

/** The English text of each key, the fallback when the host has no translation. */
export const fallbacks = flatten(en);

/** Every leaf key, `feed.title`, for a typed `t()`. */
export type TextKey = keyof typeof fallbacks;
