import { expect, test } from 'bun:test';
import { MANIFEST_FORMAT } from '@nxgt/mail-i18n';
import { EXPECTED_EMAILS, manifestProblem } from './build-mail';

const emails = Object.fromEntries(EXPECTED_EMAILS.map((name) => [name, {}]));

test('the expected build passes', () => {
	expect(
		manifestProblem({ formatVersion: MANIFEST_FORMAT, emails }),
	).toBeNull();
});

test('another format or another set of e-mails fails', () => {
	expect(manifestProblem({ formatVersion: 99, emails })).toContain('format');
	expect(
		manifestProblem({
			formatVersion: MANIFEST_FORMAT,
			emails: { welcome: {} },
		}),
	).toContain('expected');
});
