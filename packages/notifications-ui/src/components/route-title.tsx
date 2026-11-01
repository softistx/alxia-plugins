import type { TextKey } from '../locales';
import { useT } from './use-t';

/** A route's `handle.title`: the page's one `h1`, drawn by the host's shell. */
export function RouteTitle({ text }: { text: TextKey }) {
	return useT()(text);
}
