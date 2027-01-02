/**
 * A tournament organization's ban of a user: it keeps the user from joining the organization's
 * tournaments until it expires, or for good when it has no expiry.
 */

export function isActive(
	{ expiresAt }: { expiresAt: Temporal.Instant | null },
	now = Temporal.Now.instant(),
) {
	return expiresAt === null || Temporal.Instant.compare(expiresAt, now) > 0;
}
