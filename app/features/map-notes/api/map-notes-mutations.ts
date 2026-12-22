"use server";

import { reload, respond } from "@solidjs/web";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { defineMutation } from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { LimitReachedError } from "~/utils/errors";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as MapNote from "../core/MapNote";
import * as MapNoteRepository from "../MapNoteRepository.server";
import { saveMapNoteSchema } from "../map-notes-schemas";
import * as queries from "./map-notes-queries";

/** Saves a plan as the viewer's note (see `MapNote`), answering with its id. Refreshes nothing, the planner shows no notes. */
export const saveMapNote = defineMutation(
	saveMapNoteSchema,
	async ({ tabs: drafts, visibility }, { user }) => {
		if (visibility.type === "PUBLIC") {
			requireRole("PUBLIC_MAP_NOTE_ADDER");
		}
		if (visibility.type === "TEAM") {
			const teams = await TeamRepository.findAllByMemberUserId(user.id);
			errorToastIfFalsy(
				teams.some((team) => team.id === visibility.teamId),
				"You can only share notes with a team you are on",
			);
		}

		const tabs = drafts.flatMap((draft) => {
			const content = MapNote.contentOf(draft);
			return content ? [content] : [];
		});
		if (tabs.length !== drafts.length) {
			errorToast("A tab couldn't be read as a plan");
		}

		try {
			const noteId = await MapNoteRepository.insertOwn(tabs, visibility);

			return respond({ noteId }, { revalidate: [] });
		} catch (error) {
			if (error instanceof LimitReachedError) {
				errorToast("You have reached the maximum number of notes");
			}
			throw error;
		}
	},
);

/** Deletes one of the viewer's notes. */
export const deleteMapNote = defineMutation(id, async (noteId) => {
	await MapNoteRepository.deleteOwnById(noteId);

	return reload({ revalidate: [queries.mapNotes.key] });
});
