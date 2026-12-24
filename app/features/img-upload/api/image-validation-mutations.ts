"use server";

import { REVALIDATE_ALL } from "@solidjs/web";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { defineMutation } from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import {
	badRequestIfFalsy,
	notFoundIfNullish,
	successToast,
} from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as ImageRepository from "../ImageRepository.server";
import { validateImagesSchema } from "../upload-schemas";

// the images are part of many pages' data, so these refresh every query

/** Approves the images, so everyone sees them. */
export const validateImages = defineMutation(
	validateImagesSchema,
	async (imageIds) => {
		requireRole("STAFF");

		for (const imageId of imageIds) {
			const image = badRequestIfFalsy(await ImageRepository.findById(imageId));

			await ImageRepository.validateById(imageId);

			if (image.tournamentId) {
				clearTournamentDataCache(image.tournamentId);
			}
		}

		return successToast(
			imageIds.length === 1 ? "Image approved" : "Images approved",
			{ revalidate: REVALIDATE_ALL },
		);
	},
);

/** Deletes an image that breaks the rules. */
export const rejectImage = defineMutation(id, async (imageId) => {
	requireRole("STAFF");

	const image = notFoundIfNullish(await ImageRepository.findById(imageId));

	await ImageRepository.deleteById(imageId);
	await ModActionLogRepository.insert({
		type: "REJECT_IMAGE",
		targetUserId: image.submitterUserId,
		metadata: null,
	});

	return successToast("The image was deleted", { revalidate: REVALIDATE_ALL });
});
