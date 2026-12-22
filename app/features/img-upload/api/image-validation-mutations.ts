"use server";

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

// the images are part of many pages' data: a success toast names no query, which refreshes every one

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

		successToast(imageIds.length === 1 ? "Image approved" : "Images approved");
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

	successToast("The image was deleted");
});
