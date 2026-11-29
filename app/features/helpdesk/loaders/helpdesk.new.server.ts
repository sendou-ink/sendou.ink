import { requireUser } from "~/features/auth/core/user.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import type { ReadBeforeAskingNote } from "../helpdesk-constants";

export const loader = async (): Promise<{
	/** Shown before the category picker, `null` to skip the step. */
	note: ReadBeforeAskingNote | null;
	blockReason: HelpdeskPost.NewPostBlockReason | null;
}> => {
	const user = requireUser();

	return {
		// the site helpdesk has no note, tournaments write their own
		note: null,
		blockReason: HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId: null,
			}),
		}),
	};
};
