import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	type Mailer,
	type Rendered as MailRendered,
	pickLocale,
} from '@nxgt/mail';
import { createMailRenderer, type MailRenderer } from '@nxgt/mail/renderer';
import { z } from 'zod';
import type { Params } from '../render';

/** A host's mail template: typed function from the rule's params to a rendered mail (plan, Q2). */
export type MailTemplate = (
	params: Params,
	context: MailTemplateContext,
) => MailRendered;

export interface MailTemplateContext {
	/** The contact's locale tag, as the host's `Recipients` returned it. */
	readonly locale: string;
	readonly brand: string;
	/** The signed one-click unsubscribe link for this user and type. */
	readonly unsubscribeUrl: string;
}

/** What goes on the host's `mails` queue: a mail already rendered, so the worker only sends. */
export const mailJob = z.object({
	to: z.string().min(1),
	subject: z.string(),
	html: z.string(),
	text: z.string(),
	headers: z.record(z.string(), z.string()).optional(),
	idempotencyKey: z.string().min(1).max(256),
	tags: z.record(z.string(), z.string()).optional(),
});
export type MailJob = z.infer<typeof mailJob>;

/**
 * The part of an `@nxgt/redis` queue the engine needs: a bound queue of
 * `mailJob` fits. The `id` makes a retried subscriber add the job once.
 */
export interface MailsQueue {
	add(data: MailJob, options?: { id?: string }): Promise<unknown>;
}

/** What the host's mail worker runs for each job: hands the mail to the transport, and throws on failure so the queue retries. */
export async function sendMailJob(mailer: Mailer, job: MailJob): Promise<void> {
	const { headers, tags, ...rest } = mailJob.parse(job);
	await mailer.send({
		...rest,
		...(headers === undefined ? {} : { headers }),
		...(tags === undefined ? {} : { tags }),
	});
}

const BASE = ['generic', 'generic-action'] as const;
/** The name of the base e-mail a rule asks for with `template: 'generic'`: a mail name, never a texts key (see `GENERIC_TEMPLATE` in `texts.ts`). */
export const GENERIC_MAIL = 'generic';

/** The folder `scripts/build-mail.ts` wrote, found from this file whether it runs from `src/` or `dist/`. */
function builtDir(): string {
	let dir = dirname(fileURLToPath(import.meta.url));
	for (let i = 0; i < 4; i++) {
		const candidate = join(dir, 'mails');
		if (existsSync(join(candidate, 'mail-manifest.json'))) return candidate;
		dir = dirname(dir);
	}
	throw new Error(
		'notifications: the base e-mails are not built (mails/mail-manifest.json): run `bun run build:mail` in the package',
	);
}

let renderer: MailRenderer | undefined;

/** The shipped base templates; the renderer is read once, on first use. */
export function baseTemplates(): {
	render(
		name: (typeof BASE)[number],
		variables: Record<string, string>,
		wanted: string,
	): { rendered: MailRendered; locale: string };
} {
	return {
		render(name, variables, wanted) {
			renderer ??= createMailRenderer({ dir: builtDir() });
			const locale = pickLocale(
				wanted,
				renderer.locales,
				renderer.locales[0] as string,
			);
			return { rendered: renderer.render(name, variables, { locale }), locale };
		},
	};
}
