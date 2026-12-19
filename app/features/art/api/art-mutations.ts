"use server";

import { defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { logger } from "~/utils/logger";
import { badRequestIfFalsy, successToast } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as ArtRepository from "../ArtRepository.server";

/** Deletes an art piece without an author (in the uploader's art), by someone who can edit it. */
export const deleteArt = defineMutation(id, async (artId) => {
	// the image stays on static hosting; storage is cheap and a cleanup routine can come later
	const artToDelete = badRequestIfFalsy(await ArtRepository.findById(artId));
	requirePermission(artToDelete, "EDIT");

	await ArtRepository.deleteById(artId);

	successToast("Deleting art successful");
});

/** Removes the viewer from the users an art piece is made of. */
export const unlinkArt = defineMutation(id, async (artId, { user }) => {
	logger.info("Unlinking art", {
		userId: user.id,
		artId,
	});

	await ArtRepository.unlinkOwnFromArt(artId);

	successToast("Unlinking art successful");
});
