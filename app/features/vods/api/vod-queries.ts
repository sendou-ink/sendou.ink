import { query } from "@solidjs/router";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import { hasPermission } from "~/modules/permissions/utils";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { redirect } from "~/utils/http";
import { notFound, notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject, modeShort, numericEnum } from "~/utils/schema";
import { VODS_PAGE } from "~/utils/urls";
import * as VodRepository from "../VodRepository.server";
import { VODS_PAGE_BATCH_SIZE, videoMatchTypes } from "../vods-constants";
import { vodsSearchParams } from "../vods-search-params";
import { vodToVideoBeingAdded } from "../vods-utils";

export type VodToEdit = NonNullable<Awaited<ReturnType<typeof vodToEdit>>>;

/** A page of the VoDs of `/vods` matching its filters. A page past the last redirects to the last. */
export const vods = query(
	async (searchParams: SearchParamsValues<typeof vodsSearchParams.shape>) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			vodsSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { page, weapon, mode, stageId, type } = parsedSearchParams.output;

		const filters = {
			weapon: weapon ?? undefined,
			mode: mode ?? undefined,
			stageId: stageId ?? undefined,
			type: type ?? undefined,
		};

		const pageVods = await VodRepository.findVods({
			...filters,
			limit: VODS_PAGE_BATCH_SIZE,
			offset: (page - 1) * VODS_PAGE_BATCH_SIZE,
		});
		const totalCount = await VodRepository.countVods(filters);

		const pagesCount = Math.max(
			1,
			Math.ceil(totalCount / VODS_PAGE_BATCH_SIZE),
		);
		if (page > pagesCount) {
			throw redirect(
				vodsSearchParams.href(VODS_PAGE, {
					...parsedSearchParams.output,
					page: pagesCount,
				}),
			);
		}

		return { vods: pageVods, currentPage: page, pagesCount };
	},
	"vods",
);

/** The VoD of `/vods/:id` with its matches. */
export const vod = query(async (vodId: string) => {
	"use server";

	const { id } = parseParams({ params: { id: vodId }, schema: idObject });

	return notFoundIfNullish(await VodRepository.findVodById(id));
}, "vod");

/** The VoD the form of `/vods/new` edits, `null` for a new one or when the viewer can't edit it. */
export const vodToEdit = query(async (vodId: number | null) => {
	"use server";

	const user = requireUser();

	if (vodId === null) return null;

	const { id } = parseParams({
		params: { id: String(vodId) },
		schema: idObject,
	});
	const editedVod = notFoundIfNullish(await VodRepository.findVodById(id));

	if (!hasPermission(editedVod, "EDIT", user)) return null;

	return { ...vodToVideoBeingAdded(editedVod), id: editedVod.id };
}, "vodToEdit");

const vodsSearchParamsSchema = v.object({
	page: v.pipe(v.number(), v.integer(), v.minValue(1)),
	weapon: v.nullable(numericEnum(mainWeaponIds)),
	mode: v.nullable(modeShort),
	stageId: v.nullable(numericEnum(stageIds)),
	type: v.nullable(v.picklist(videoMatchTypes)),
});
