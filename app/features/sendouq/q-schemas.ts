import * as v from "valibot";
import { textAreaOptional, textField } from "~/form/fields";
import { isValidFriendCode } from "~/utils/schema";
import { FRIEND_CODE_MAX_LENGTH, SENDOUQ } from "./q-constants";

export const joinQueueSchema = v.object({
	/** Straight to looking alone, rather than preparing a group first. */
	direct: v.boolean(),
});

export const updateGroupNoteSchema = v.object({
	value: textAreaOptional({
		label: "labels.note",
		maxLength: SENDOUQ.OWN_PUBLIC_NOTE_MAX_LENGTH,
	}),
});

/**
 * Friend code as the user typed it: dashes and spaces anywhere and the "SW-" prefix are optional.
 * Pass through `normalizeFriendCode` before storing it.
 */
export const friendCodeField = textField({
	label: "labels.friendCode",
	maxLength: FRIEND_CODE_MAX_LENGTH,
	leftAddon: "SW-",
	placeholder: "placeholders.friendCode",
	inputMode: "numeric",
	validate: {
		func: isValidFriendCode,
		message: "forms:errors.invalidFriendCode",
	},
});

export const addFriendCodeSchema = v.object({
	friendCode: friendCodeField,
});
