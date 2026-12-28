import { query } from "@solidjs/router";
import { getUser } from "~/features/auth/core/user.server";
import type { StageId } from "~/modules/in-game-lists/types";
import * as MapNoteRepository from "../MapNoteRepository.server";

/** The notes of a stage the viewer sees, in any mode, loaded where they are shown. None without a logged-in viewer. */
export const mapNotes = query(async (stageId: StageId) => {
	"use server";
	if (!getUser()) return [];

	return MapNoteRepository.findAllVisibleByStageId(stageId);
}, "mapNotes");
