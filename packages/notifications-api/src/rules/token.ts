import { createHmac, timingSafeEqual } from 'node:crypto';

/** What an unsubscribe link says: this user stops the mail of this type, in this tenant. */
export interface UnsubscribeClaims {
	readonly tenant: string;
	readonly userId: string;
	/** The `NotificationType.key`. */
	readonly type: string;
}

const VERSION = 1;
const MIN_SECRET_LENGTH = 32;

/** Refuses a secret too short to sign with. */
export function checkSecret(secret: string): void {
	if (secret.length < MIN_SECRET_LENGTH) {
		throw new Error(
			`notifications: the unsubscribe secret must be at least ${MIN_SECRET_LENGTH} characters`,
		);
	}
}

function signature(secret: string, body: string): Buffer {
	return createHmac('sha256', secret).update(body).digest();
}

// Temporary, until @nxgt/mail#115 (tracked in alxia-plugins#17): a signing helper for unsubscribe tokens.
/**
 * A signed, URL-safe token: `base64url(claims).base64url(HMAC-SHA256)`. It
 * has no expiry, since an unsubscribe link in an old mail must keep working,
 * and it can only switch mail off.
 */
export function signUnsubscribeToken(
	secret: string,
	claims: UnsubscribeClaims,
): string {
	const body = Buffer.from(
		JSON.stringify([VERSION, claims.tenant, claims.userId, claims.type]),
	).toString('base64url');
	return `${body}.${signature(secret, body).toString('base64url')}`;
}

/** The claims of a token this secret signed, or `null` for anything else. */
export function verifyUnsubscribeToken(
	secret: string,
	token: string,
): UnsubscribeClaims | null {
	const parts = token.split('.');
	if (parts.length !== 2) return null;
	const [body, sig] = parts as [string, string];
	const expected = signature(secret, body);
	const given = Buffer.from(sig, 'base64url');
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
		return null;
	}
	try {
		const [version, tenant, userId, type] = JSON.parse(
			Buffer.from(body, 'base64url').toString('utf8'),
		) as unknown[];
		if (
			version !== VERSION ||
			typeof tenant !== 'string' ||
			typeof userId !== 'string' ||
			typeof type !== 'string'
		) {
			return null;
		}
		return { tenant, userId, type };
	} catch {
		return null;
	}
}
