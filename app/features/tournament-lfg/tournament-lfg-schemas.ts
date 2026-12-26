import * as v from "valibot";
import {
	idConstant,
	textAreaOptional,
	toggle,
	userSearch,
} from "~/form/fields";
import { id } from "~/utils/schema";

const noteFieldSchema = textAreaOptional({
	label: "labels.note",
	maxLength: 160,
});

export const addSubFormSchema = v.object({
	tournamentId: idConstant(),
	message: noteFieldSchema,
});

export const addSubForUserFormSchema = v.object({
	...addSubFormSchema.entries,
	userId: userSearch({ label: "labels.user" }),
});

const stayAsSubFieldSchema = toggle({
	label: "labels.stayAsSub",
	bottomText: "bottomTexts.stayAsSub",
});

export const joinQueueFormSchema = v.object({
	tournamentId: idConstant(),
	note: noteFieldSchema,
	stayAsSub: stayAsSubFieldSchema,
});

export const updateGroupFormSchema = v.object({
	tournamentId: idConstant(),
	note: noteFieldSchema,
});

/** The tournament whose queue a mutation acts on the user's own group in. */
export const ownGroupSchema = v.object({
	tournamentId: id,
});

/** The group a like, an undo of one or an accept acts on. */
export const targetGroupSchema = v.object({
	tournamentId: id,
	targetTeamId: id,
});

/** The member of the own group (or the user whose group or sub post) a mutation acts on. */
export const targetUserSchema = v.object({
	tournamentId: id,
	userId: id,
});

export const setStayAsSubSchema = v.object({
	tournamentId: id,
	stayAsSub: v.boolean(),
});
