/**
 * Rules of how a user-submitted image enters the moderation queue: how many of a user's uploads
 * may wait in it at once.
 */
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as ImageRepository from "../ImageRepository.server";
import { MAX_UNVALIDATED_IMG_COUNT } from "../upload-constants";

/** Refuses with an error toast when the user already has {@link MAX_UNVALIDATED_IMG_COUNT} images waiting for moderation. */
export async function requireUploadSlot(user: Pick<AuthenticatedUser, "id">) {
	errorToastIfFalsy(
		(await ImageRepository.countUnvalidatedBySubmitterUserId(user.id)) <
			MAX_UNVALIDATED_IMG_COUNT,
		"Too many unvalidated images",
	);
}
