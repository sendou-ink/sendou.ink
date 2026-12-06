import * as MapNote from "~/features/map-notes/core/MapNote";
import * as MapNoteRepository from "~/features/map-notes/MapNoteRepository.server";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = {
	/** User saving the note, as they would themselves from the planner. */
	authorId: number;
	/** The tabs of the plan saved, in order: each one's board, name and the text written for it. */
	tabs: Array<{
		board: PlanDocument.PlanDocument;
		name?: string;
		text?: string;
	}>;
	/** Who besides the author sees it, private unless told otherwise. */
	visibility?: MapNote.Visibility;
};

/** A map note: a map planner plan saved with texts, of one empty tab unless told otherwise. */
export const { create } = defineFactory({
	defaults: () => ({
		tabs: [{ board: PlanDocument.empty({ stageId: 0, mode: "SZ" }) }],
	}),
	insert: async ({
		authorId,
		tabs,
		visibility = { type: "PRIVATE" },
	}: InsertArgs) => {
		const planTabs = tabs.map((tab) => ({
			id: PlanDocument.newId(),
			name: tab.name ?? "",
			board: tab.board,
		}));
		const texts = Object.fromEntries(
			planTabs.map((planTab, index) => [planTab.id, tabs[index].text ?? ""]),
		);
		const contents = MapNote.draftsOf({ tabs: planTabs }, texts).map(
			(draft) => {
				const content = MapNote.contentOf(draft);
				if (!content) throw new Error("The board can't be saved as a note");

				return content;
			},
		);

		const id = await actAs(authorId, () =>
			MapNoteRepository.insertOwn(contents, visibility),
		);

		return { id };
	},
});
