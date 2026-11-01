/**
 * Builds the base e-mails: `maizzle build` in `mail/`, which writes the HTML
 * and text of each e-mail per locale, and the manifest, to `mails/`. Then
 * checks the manifest is a format `@nxgt/mail` 1.2.0 reads and that exactly
 * the promised e-mails were built. Run by the package's `build`; a host never
 * runs it, the package ships `mails/`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MANIFEST_FORMAT } from '@nxgt/mail-i18n';
import { $ } from 'bun';

export const EXPECTED_EMAILS = ['generic', 'generic-action'] as const;

const MAIL_DIR = fileURLToPath(new URL('../mail/', import.meta.url));
const MANIFEST = fileURLToPath(
	new URL('../mails/mail-manifest.json', import.meta.url),
);

/** The newest manifest format the oldest `@nxgt/mail` of the peer range reads. */
export const PEER_FLOOR_READS = 1;

interface BuiltManifest {
	readonly formatVersion?: unknown;
	readonly emails: Readonly<Record<string, unknown>>;
}

/** Why the manifest cannot be shipped, or `null`. */
export function manifestProblem(manifest: BuiltManifest): string | null {
	if (manifest.formatVersion !== MANIFEST_FORMAT) {
		return `build-mail: manifest format ${String(manifest.formatVersion)}, where @nxgt/mail-i18n writes ${MANIFEST_FORMAT}`;
	}
	if (MANIFEST_FORMAT > PEER_FLOOR_READS) {
		return `build-mail: manifest format ${MANIFEST_FORMAT} is newer than @nxgt/mail 1.2.0 reads (${PEER_FLOOR_READS}): raise the peer's floor`;
	}
	const built = Object.keys(manifest.emails).sort();
	const same =
		built.length === EXPECTED_EMAILS.length &&
		built.every((email, i) => email === EXPECTED_EMAILS[i]);
	return same
		? null
		: `build-mail: built ${built.join(', ') || 'no e-mail'}, expected ${EXPECTED_EMAILS.join(', ')}`;
}

async function main(): Promise<void> {
	const build = await $`maizzle build`.cwd(MAIL_DIR).nothrow();
	if (build.exitCode !== 0) {
		console.error('build-mail: maizzle build failed, see its output above');
		process.exit(1);
	}
	const manifest: BuiltManifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
	const problem = manifestProblem(manifest);
	if (problem !== null) {
		console.error(problem);
		process.exit(1);
	}
	console.log(
		`notifications-api: ${EXPECTED_EMAILS.length} base e-mails built`,
	);
}

if (import.meta.main) await main();
