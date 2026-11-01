import { GENERIC_MAIL } from '../mail';

/**
 * The texts keys a rule's words may live under, in order: its template, then
 * its type. The base e-mail's name (`generic`) names a mail, never a texts key.
 */
export function textKeys(
	template: string | undefined,
	type: string,
): readonly string[] {
	return template === undefined || template === GENERIC_MAIL
		? [type]
		: [template, type];
}
