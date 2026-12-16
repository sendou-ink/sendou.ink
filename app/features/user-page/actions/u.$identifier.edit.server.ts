import { requireUser } from "~/features/auth/core/user.server";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import type { ImageFieldValue } from "~/form/image-field";
import { redirect } from "~/utils/http";
import { errorToastIfFalsy } from "~/utils/remix.server";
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

		const isSupporter = user.roles?.includes("SUPPORTER");
		if (!isSupporter) {
			const current = await UserRepository.findEditableProfileById(user.id);
			errorToastIfFalsy(
				isKeptOrRemoved(body.customAvatar, current?.customAvatarImgId),
				"Only supporters can set a new custom avatar",
			);
		}

		const data = await resolveImages();

		const [subjectPronoun, objectPronoun] = data.pronouns ?? [null, null];
		const pronouns =
			subjectPronoun && objectPronoun
				? JSON.stringify({ subject: subjectPronoun, object: objectPronoun })
				: null;

		const isArtist = user.roles?.includes("ARTIST");

		const editedUser = await UserRepository.updateOwnProfile({
			country: data.country,
			customUrl: data.customUrl,
			customName: data.customName,
			pronouns,
			inGameName: data.inGameName,
			commissionsOpen: toDBBoolean(Boolean(isArtist) && data.commissionsOpen),
			commissionText: isArtist ? data.commissionText : null,
			customAvatarImgId: data.customAvatar,
		});

		for (const tournamentId of editedUser.inGameNameUpdatedTournamentIds) {
			clearTournamentDataCache(tournamentId);
		}

		throw redirect(userPage(editedUser));
	},
);

function isKeptOrRemoved(
	avatar: ImageFieldValue,
	currentImgId: number | null | undefined,
) {
	return (
		avatar === null ||
		(avatar.type === "EXISTING" && avatar.imgId === currentImgId)
	);
}
