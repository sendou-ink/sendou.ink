"use server";

import { redirect } from "@solidjs/web";
import type * as v from "valibot";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import type { WeaponPoolItem } from "~/form/fields/WeaponPoolFormField";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import type { MainWeaponId, StageId } from "~/modules/in-game-lists/types";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { badRequestIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { userVodsPage, vodVideoPage } from "~/utils/urls";
import * as VodRepository from "../VodRepository.server";
import { vodFormSchemaServer } from "../vods-schemas.server";
import type { VideoBeingAdded } from "../vods-types";
import * as queries from "./vod-queries";

const USER_PAGE_KEYS = [
	userPageQueries.userPageLayout.key,
	userPageQueries.userWidgets.key,
	userPageQueries.userVods.key,
];

/** Adds the VoD of the VoD form, by a video adder, or saves the edits of the one it edits, and goes to its page. */
export const saveVod = defineFormMutation(
	vodFormSchemaServer,
	async (values, { user }) => {
		// editing is authorized by the VOD's EDIT permission in the schema
		if (!values.vodToEditId) {
			requireRole("VIDEO_ADDER");
		}

		// players are saved per weapon, a match without weapons would lose its POV
		const missingErrors = missingFieldErrors(values);
		if (missingErrors) return fieldErrors(missingErrors);

		const video = transformFormDataToVideo(values);

		const savedVideo = values.vodToEditId
			? await VodRepository.update({
					...video,
					id: values.vodToEditId,
				})
			: await VodRepository.insert({
					...video,
					submitterUserId: user.id,
				});

		return redirect(vodVideoPage(savedVideo.id), {
			revalidate: [
				queries.vodDetails.key,
				queries.vods.key,
				queries.vodToEdit.key,
				...USER_PAGE_KEYS,
			],
		});
	},
);

/** Deletes a VoD the user can edit and goes to their own VoDs. */
export const deleteVod = defineMutation(id, async (vodId, { user }) => {
	const vod = badRequestIfFalsy(await VodRepository.findVodById(vodId));

	requirePermission(vod, "EDIT");

	await VodRepository.deleteById(vod.id);

	return redirect(userVodsPage(user), {
		// not the deleted VoD's own page, which is still shown as this lands
		revalidate: [queries.vods.key, queries.vodToEdit.key, ...USER_PAGE_KEYS],
	});
});

type VodFormData = v.InferOutput<typeof vodFormSchemaServer>;

function transformFormDataToVideo(data: VodFormData): VideoBeingAdded {
	return {
		type: data.type,
		youtubeUrl: data.youtubeUrl,
		title: data.title,
		date: data.date,
		pov: data.type === "CAST" ? undefined : transformPov(data.pov),
		matches: data.matches.map((match) => ({
			startsAt: match.startsAt,
			mode: match.mode,
			stageId: match.stageId as StageId,
			weapons:
				data.type === "CAST"
					? [
							...weaponPoolToIds(match.weaponsTeamOne ?? []),
							...weaponPoolToIds(match.weaponsTeamTwo ?? []),
						]
					: typeof match.weapon === "number"
						? [match.weapon as MainWeaponId]
						: [],
		})),
	};
}

function missingFieldErrors(data: VodFormData) {
	const teamSize = data.teamSize ? Number(data.teamSize) : 4;
	const errors: Record<string, string> = {};

	if (data.type !== "CAST" && !transformPov(data.pov)) {
		errors.pov = "forms:errors.required";
	}

	for (const [matchIdx, match] of data.matches.entries()) {
		if (data.type !== "CAST") {
			if (typeof match.weapon !== "number") {
				errors[`matches[${matchIdx}].weapon`] = "forms:errors.required";
			}
			continue;
		}

		for (const team of ["weaponsTeamOne", "weaponsTeamTwo"] as const) {
			if ((match[team]?.length ?? 0) < teamSize) {
				errors[`matches[${matchIdx}].${team}`] = "forms:errors.required";
			}
		}
	}

	return Object.keys(errors).length > 0 ? errors : null;
}

function weaponPoolToIds(pool: WeaponPoolItem[]): MainWeaponId[] {
	return pool.map((item) => item.id as MainWeaponId);
}

function transformPov(
	pov:
		| { type: "USER"; userId?: number }
		| { type: "NAME"; name: string }
		| undefined,
):
	| { type: "USER"; userId: number }
	| { type: "NAME"; name: string }
	| undefined {
	if (!pov) return undefined;
	if (pov.type === "NAME") return pov;
	if (pov.type === "USER" && pov.userId) {
		return { type: "USER", userId: pov.userId };
	}
	return undefined;
}
