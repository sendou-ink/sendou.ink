"use server";

import { redirect } from "@solidjs/web";
import * as R from "remeda";
import { notify } from "~/features/notifications/core/notify.server";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { databaseTimestampNow } from "~/utils/dates";
import { logger } from "~/utils/logger";
import {
	badRequestIfFalsy,
	errorToastIfFalsy,
	successToast,
} from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as ArtRepository from "../ArtRepository.server";
import { uploadArtImage } from "../art-image.server";
import { artFormSchema } from "../art-schemas";
import { userArtPage } from "../art-urls";
import * as queries from "./art-queries";

/** The queries showing art: its own pages and the user pages of who made it. */
const ART_KEYS = [
	queries.artListing.key,
	queries.artTags.key,
	queries.artForm.key,
	userPageQueries.userPageLayout.key,
	userPageQueries.userWidgets.key,
	userPageQueries.userArt.key,
];

/** Adds the art of the art form, or saves the edits of the one it edits, by an artist, and goes to their art. */
export const saveArt = defineFormMutation(
	artFormSchema,
	async (values, { user }) => {
		requireRole("ARTIST");

		const linkedUsers = R.unique(
			values.linkedUsers.filter((userId) => typeof userId === "number"),
		);

		if (values.artId) {
			const existingArt = badRequestIfFalsy(
				await ArtRepository.findById(values.artId),
			);
			requirePermission(existingArt, "EDIT");

			const editedArtId = await ArtRepository.update(values.artId, {
				description: values.description,
				isShowcase: values.isShowcase,
				linkedUsers,
				tags: values.tags,
			});

			notify({
				userIds: R.difference(linkedUsers, existingArt.linkedUserIds),
				notification: {
					type: "TAGGED_TO_ART",
					meta: {
						adderUsername: user.username,
						adderId: user.id,
						artId: editedArtId,
					},
				},
			});
		} else {
			errorToastIfFalsy(values.img?.type === "NEW", "Art image is missing");

			const addedArt = await ArtRepository.insert({
				description: values.description,
				url: await uploadArtImage(values.img),
				validatedAt: user.roles.includes("SUPPORTER")
					? databaseTimestampNow()
					: null,
				linkedUsers,
				tags: values.tags,
			});

			notify({
				userIds: linkedUsers,
				notification: {
					type: "TAGGED_TO_ART",
					meta: {
						adderUsername: user.username,
						adderId: user.id,
						artId: addedArt.id,
					},
				},
			});
		}

		return redirect(userArtPage(user), {
			revalidate: ART_KEYS,
		});
	},
);

/** Deletes an art piece without an author (in the uploader's art), by someone who can edit it. */
export const deleteArt = defineMutation(id, async (artId) => {
	// the image stays on static hosting; storage is cheap and a cleanup routine can come later
	const artToDelete = badRequestIfFalsy(await ArtRepository.findById(artId));
	requirePermission(artToDelete, "EDIT");

	await ArtRepository.deleteById(artId);

	return successToast("Deleting art successful", { revalidate: ART_KEYS });
});

/** Removes the viewer from the users an art piece is made of. */
export const unlinkArt = defineMutation(id, async (artId, { user }) => {
	logger.info("Unlinking art", {
		userId: user.id,
		artId,
	});

	await ArtRepository.unlinkOwnFromArt(artId);

	return successToast("Unlinking art successful", { revalidate: ART_KEYS });
});
