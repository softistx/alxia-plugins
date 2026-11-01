import { NotificationsError } from '../errors';
import { type Params, type Rendered, renderTemplate } from '../render';
import { GENERIC_TEMPLATE } from '../texts';
import { localeOf, tenantIdOf } from './context';
import type { NotifyInput, NotifyScope, ServiceContext } from './types';

/** What an item stores: its template key, its params and the text rendered in the user's locale now. */
export interface ItemText {
	readonly templateKey: string;
	readonly params: Params;
	readonly text: Rendered;
}

/** Resolves the text of a `notify` input, or throws `unknown-template` when there is none. */
export async function textOf(
	ctx: ServiceContext,
	scope: NotifyScope,
	input: NotifyInput,
): Promise<ItemText> {
	const templateKey =
		input.templateKey ?? (input.title !== undefined ? GENERIC_TEMPLATE : '');
	const params: Params =
		input.templateKey === undefined
			? { title: input.title ?? '', body: input.body ?? '' }
			: (input.params ?? {});
	const locale = await localeOf(ctx, input.userId, tenantIdOf(scope));
	const rendered =
		templateKey === ''
			? undefined
			: renderTemplate(ctx.texts, locale, templateKey, params);
	const text: Rendered | undefined =
		rendered ??
		(input.title === undefined
			? undefined
			: { title: input.title, body: input.body ?? null });
	if (!text) {
		throw new NotificationsError('notifications.errors.unknown-template', {
			templateKey,
		});
	}
	return { templateKey, params, text };
}
