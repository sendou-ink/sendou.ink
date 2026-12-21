/**
 * Who is banned from the site, held in memory so every request can check its user without a query. Whatever
 * writes `User.banned` (banning, unbanning, account migration) calls `refresh` after.
 */
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import * as BanStatus from "./BanStatus";

let bannedUsers = await AdminRepository.findAllBannedUsers();

/** Whether the user is banned right now, as of the last `refresh`. */
export function isBanned(userId: number) {
	return BanStatus.isActive(bannedUsers.get(userId)?.banned);
}

/** Whether the user is banned right now by a ban staff gave, not an automatic one, as of the last `refresh`. */
export function isBannedByStaff(userId: number) {
	return isBanned(userId) && Boolean(bannedUsers.get(userId)?.isBannedByStaff);
}

/** Whether staff revoked the banned user's access to the site helpdesk, as of the last `refresh`. */
export function isHelpdeskRevoked(userId: number) {
	return Boolean(bannedUsers.get(userId)?.isHelpdeskRevoked);
}

/** Reloads the banned users from the database. */
export async function refresh() {
	bannedUsers = await AdminRepository.findAllBannedUsers();
}
