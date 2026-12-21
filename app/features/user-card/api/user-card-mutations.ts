"use server";

import { redirect, reload } from "@solidjs/web";
import type { PeakXP } from "~/db/tables-json";
import * as PrivateUserNoteRepository from "~/features/sendouq/PrivateUserNoteRepository.server";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import { id } from "~/utils/schema";
import { userPage } from "~/utils/urls";
import * as UserCardRepository from "../UserCardRepository.server";
import {
	updateUserCardSchema,
	userCardNoteSaveSchema,
} from "../user-card-schemas";
import type { HideableUserCardStat } from "../user-card-types";
import { isValidUnverifiedXp } from "../user-card-utils";

// the note and the edited card show on the cards of any page, wherever their data comes from
const EVERY_QUERY = "*";

/** Saves the viewer's card edit form and goes back where they came from, by default their user page. */
export const updateUserCard = defineFormMutation(
	updateUserCardSchema,
	async (values, { user }) => {
		const verifiedXp = values.unverifiedXpPoints
			? await UserCardRepository.findVerifiedXpByUserId(
					user.id,
					values.xpDivision,
				)
			: null;

		if (
			values.unverifiedXpPoints &&
			!isValidUnverifiedXp({
				unverified: values.unverifiedXpPoints,
				verified: verifiedXp?.points ?? null,
			})
		) {
			return fieldErrors({
				unverifiedXpPoints: "forms:errors.unverifiedXpNotAboveVerified",
			});
		}

		const data = await resolveImageFields({
			schema: updateUserCardSchema,
			data: values,
		});

		const isSupporter = Boolean(user.roles?.includes("SUPPORTER"));

		await UserCardRepository.updateOwnCard({
			shortBio: data.shortBio || null,
			...resolveBanner({ ...data, isSupporter }),
			xpDivision: data.xpDivision,
			unverifiedPeakXP:
				data.unverifiedXpPoints && verifiedXp
					? peakXP(
							data.unverifiedXpPoints,
							data.xpDivision ?? verifiedXp.region,
						)
					: null,
			hiddenCardStats: resolveHiddenStats(data),
		});

		return redirect(values.returnTo ?? userPage(user), {
			revalidate: EVERY_QUERY,
		});
	},
);

/** Saves the viewer's private note on a user, deleting it when it says nothing (no text, neutral). */
export const saveUserCardNote = defineFormMutation(
	userCardNoteSaveSchema,
	async (values) => {
		if (values.comment === null && values.sentiment === "NEUTRAL") {
			await PrivateUserNoteRepository.deleteOwnNoteById(values.targetUserId);
		} else {
			await PrivateUserNoteRepository.upsertOwnNote({
				targetId: values.targetUserId,
				sentiment: values.sentiment,
				text: values.comment,
			});
		}

		return reload({ revalidate: EVERY_QUERY });
	},
);

/** Deletes the viewer's private note on the user. */
export const deleteUserCardNote = defineMutation(id, async (targetUserId) => {
	await PrivateUserNoteRepository.deleteOwnNoteById(targetUserId);

	return reload({ revalidate: EVERY_QUERY });
});

function peakXP(points: number, region: XRankPlacementRegion): PeakXP {
	return {
		overall: points,
		tentatek: region === "WEST" ? points : null,
		takoroka: region === "JPN" ? points : null,
	};
}

function resolveBanner({
	bannerType,
	bannerColor,
	bannerStageId,
	bannerImage,
	isSupporter,
}: {
	bannerType: "COLOR" | "STAGE" | "URL";
	bannerColor: string;
	bannerStageId: number;
	bannerImage: number | null;
	isSupporter: boolean;
}): { bannerPresetImg: string | null; bannerImgId: number | null } {
	switch (bannerType) {
		case "STAGE":
			return { bannerPresetImg: String(bannerStageId), bannerImgId: null };
		case "URL":
			return {
				bannerPresetImg: null,
				bannerImgId: isSupporter ? bannerImage : null,
			};
		default:
			return { bannerPresetImg: bannerColor, bannerImgId: null };
	}
}

function resolveHiddenStats(data: {
	hideXp: boolean;
	hideDiv: boolean;
}): Array<HideableUserCardStat> {
	return [
		data.hideXp ? ("XP" as const) : null,
		data.hideDiv ? ("DIV" as const) : null,
	].filter((stat) => stat !== null);
}
