import {
	signUnsubscribeToken as sign,
	verifyUnsubscribeToken as verify,
} from '@nxgt/mail/unsubscribe-token';

/** What an unsubscribe link says: this user stops the mail of this type, in this tenant. */
export interface UnsubscribeClaims {
	readonly tenant: string;
	readonly userId: string;
	/** The `NotificationType.key`. */
	readonly type: string;
}

const MIN_SECRET_LENGTH = 32;

/** Refuses a secret too short to sign with. */
export function checkSecret(secret: string): void {
	if (secret.length < MIN_SECRET_LENGTH) {
		throw new Error(
			`notifications: the unsubscribe secret must be at least ${MIN_SECRET_LENGTH} characters`,
		);
	}
}

/**
 * A signed, URL-safe token (`@nxgt/mail/unsubscribe-token`). It has no
 * expiry, since an unsubscribe link in an old mail must keep working, and it
 * can only switch mail off.
 */
export function signUnsubscribeToken(
	secret: string,
	claims: UnsubscribeClaims,
): string {
	return sign(
		{ tenant: claims.tenant, userId: claims.userId, type: claims.type },
		secret,
	);
}

/** The claims of a token this secret signed, or `null` for anything else. */
export function verifyUnsubscribeToken(
	secret: string,
	token: string,
): UnsubscribeClaims | null {
	const claims = verify(token, secret);
	if (claims === null || typeof claims !== 'object' || Array.isArray(claims)) {
		return null;
	}
	const { tenant, userId, type } = claims as Record<string, unknown>;
	if (
		typeof tenant !== 'string' ||
		typeof userId !== 'string' ||
		typeof type !== 'string'
	) {
		return null;
	}
	return { tenant, userId, type };
}
