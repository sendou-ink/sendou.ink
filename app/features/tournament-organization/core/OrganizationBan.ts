/**
 * A tournament organization's ban of a user: it keeps the user from joining the organization's
 * tournaments until it expires, or for good when it has no expiry.
 */

import { databaseTimestampToDate } from "~/utils/dates";

/** Whether the ban still applies: it has no expiry or the expiry is in the future. */
export function isActive(
	{ expiresAt }: { expiresAt: number | null },
	now = new Date(),
) {
	return expiresAt === null || databaseTimestampToDate(expiresAt) > now;
}
