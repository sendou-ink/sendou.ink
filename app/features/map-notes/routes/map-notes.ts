import type {
	LoaderFunctionArgs,
	ShouldRevalidateFunction,
} from "react-router";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { LimitReachedError } from "~/utils/errors";
import type { SerializeFrom } from "~/utils/remix";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import * as MapNote from "../core/MapNote";
import * as MapNoteRepository from "../MapNoteRepository.server";
import { mapNotesActionSchema } from "../map-notes-schemas";
import { mapNotesSearchParams } from "../map-notes-search-params";
import { MAP_NOTES_URL } from "../map-notes-urls";

export type MapNotesLoaderData = SerializeFrom<typeof loader>;

/** Notes are heavy and change only through this route, so the match page's frequent revalidations skip them. */
export const shouldRevalidate: ShouldRevalidateFunction = ({
	formAction,
	defaultShouldRevalidate,
}) => (formAction === MAP_NOTES_URL ? defaultShouldRevalidate : false);

/** The notes of a stage the viewer sees, in any mode, lazy-loaded where they are shown. None without a logged-in viewer. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
	if (!getUser()) return { notes: [] };

	const { stage: stageId } = mapNotesSearchParams.parse(request);

	return { notes: await MapNoteRepository.findAllVisibleByStageId(stageId) };
};

export const action = defineAction(
	{ body: mapNotesActionSchema },
	async ({ body }) => {
		const user = requireUser();

		switch (body._action) {
			case "SAVE_NOTE": {
				if (body.visibility.type === "PUBLIC") {
					requireRole("PUBLIC_MAP_NOTE_ADDER");
				}
				if (body.visibility.type === "TEAM") {
					const { teamId } = body.visibility;
					const teams = await TeamRepository.findAllMemberOfByUserId(user.id);
					errorToastIfFalsy(
						teams.some((team) => team.id === teamId),
						"You can only share notes with a team you are on",
					);
				}

				const tabs = body.tabs.flatMap((draft) => {
					const content = MapNote.contentOf(draft);
					return content ? [content] : [];
				});
				if (tabs.length !== body.tabs.length) {
					errorToast("A tab couldn't be read as a plan");
				}

				try {
					return {
						noteId: await MapNoteRepository.insertOwn(tabs, body.visibility),
					};
				} catch (error) {
					if (error instanceof LimitReachedError) {
						errorToast("You have reached the maximum number of notes");
					}
					throw error;
				}
			}
			case "DELETE_NOTE": {
				await MapNoteRepository.deleteOwnById(body.noteId);

				return null;
			}
		}
	},
);
