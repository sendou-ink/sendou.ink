import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { toDBBoolean } from "~/utils/sql";
import { userPage } from "~/utils/urls";
import { userEditProfileBaseSchema } from "../user-page-schemas";

export const action = defineAction(
	{ body: userEditProfileBaseSchema },
	async ({ body, resolveImages }) => {
		const user = requireUser();

		if (body.customUrl) {
			const existingUser = await UserRepository.findByCustomUrl(body.customUrl);
			if (existingUser && existingUser.id !== user.id) {
				return {
					fieldErrors: {
						customUrl: "forms:errors.profileCustomUrlDuplicate",
					},
				};
			}
		}

		const data = await resolveImages();

		const [subjectPronoun, objectPronoun] = data.pronouns ?? [null, null];
		const pronouns =
			subjectPronoun && objectPronoun
				? JSON.stringify({ subject: subjectPronoun, object: objectPronoun })
				: null;

		const isSupporter = user.roles?.includes("SUPPORTER");
		const isArtist = user.roles?.includes("ARTIST");

		const editedUser = await UserRepository.updateOwnProfile({
			country: data.country,
			customUrl: data.customUrl,
			customName: data.customName,
			pronouns,
			inGameName: data.inGameName,
			commissionsOpen: toDBBoolean(Boolean(isArtist) && data.commissionsOpen),
			commissionText: isArtist ? data.commissionText : null,
			customAvatarImgId: isSupporter ? data.customAvatar : null,
		});

		for (const tournamentId of editedUser.inGameNameUpdatedTournamentIds) {
			clearTournamentDataCache(tournamentId);
		}

		throw redirect(userPage(editedUser));
	},
);
