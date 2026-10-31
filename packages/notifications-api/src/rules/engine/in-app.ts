import { NotificationsError } from '../../errors';
import type { Params } from '../../render';
import type { NotifyInput } from '../../service';
import type { Texts } from '../../texts';
import { textKeys } from './keys';
import { text } from './record';
import type { AnyRule } from './types';

function hasText(texts: Texts, key: string): boolean {
	return Object.values(texts).some((entries) => `${key}.title` in entries);
}

/** The in-app input of a rule: a host text if there is one, else the params' own title and body. */
export function inAppInput(
	texts: Texts,
	rule: AnyRule,
	userId: string,
	eventId: string,
	params: Params,
): NotifyInput {
	const link = text(params, 'link');
	const base = {
		userId,
		type: rule.type,
		eventId,
		...(link === undefined ? {} : { link }),
	};
	for (const key of textKeys(rule.template, rule.type)) {
		if (hasText(texts, key)) {
			return { ...base, templateKey: key, params };
		}
	}
	const title = text(params, 'title');
	if (title !== undefined) {
		const body = text(params, 'body');
		return { ...base, title, ...(body === undefined ? {} : { body }) };
	}
	throw new NotificationsError('notifications.errors.unknown-template', {
		templateKey: rule.template ?? rule.type,
	});
}
