/**
 * A tournament organization's ban of a user: it keeps the user from joining the organization's
 * tournaments until it expires, or for good when it has no expiry.
 */

import { databaseTimestampToDate } from "~/utils/dates";

export function isActive(
	{ expiresAt }: { expiresAt: number | null },
	now = new Date(),
) {
	return expiresAt === null || databaseTimestampToDate(expiresAt) > now;
}
