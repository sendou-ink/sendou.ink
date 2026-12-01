import * as v from "valibot";
import { sendChatMessageSchema } from "~/features/chat/chat-schemas";
import { friendCodeField } from "~/features/sendouq/q-schemas";
import {
	radioGroup,
	stringConstant,
	textArea,
	textAreaOptional,
	textField,
	textFieldOptional,
	userSearch,
} from "~/form/fields";
import { _action } from "~/utils/schema";
import { HELPDESK_POST, type HelpdeskCategory } from "./helpdesk-constants";

const X_RANK_PLAYER_PAGE_URL = "https://sendou.ink/xsearch/player/";

const optionalMessage = textAreaOptional({
	label: "labels.helpdeskMessage",
	maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
});

const requestRoleSchema = v.object({
	category: stringConstant("REQUEST_ROLE"),
	role: radioGroup({
		label: "labels.helpdeskRole",
		items: [
			{ label: "options.helpdeskRole.ARTIST", value: "ARTIST" },
			{ label: "options.helpdeskRole.VIDEO_ADDER", value: "VIDEO_ADDER" },
		],
	}),
	workUrl: textFieldOptional({
		label: "labels.helpdeskWorkUrl",
		maxLength: HELPDESK_POST.URL_MAX_LENGTH,
		validate: "url",
	}),
	message: textArea({
		label: "labels.helpdeskRoleReason",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
});

const changeFriendCodeSchema = v.object({
	category: stringConstant("CHANGE_FRIEND_CODE"),
	friendCode: friendCodeField,
	message: optionalMessage,
});

const linkXRankSchema = v.object({
	category: stringConstant("LINK_X_RANK"),
	playerId: textField({
		label: "labels.helpdeskXRankPlayerId",
		bottomText: "bottomTexts.helpdeskXRankPlayerId",
		// room for a pasted link, which is reduced to the id as it is typed
		maxLength: HELPDESK_POST.URL_MAX_LENGTH,
		leftAddon: X_RANK_PLAYER_PAGE_URL,
		inputMode: "numeric",
		transformValue: pastedXRankPlayerUrlToId,
		regExp: {
			pattern: /^\d{1,10}$/,
			message: "forms:errors.helpdeskXRankPlayerId",
		},
	}),
	message: optionalMessage,
});

const mergeAccountsSchema = v.object({
	category: stringConstant("MERGE_ACCOUNTS"),
	oldUser: userSearch({
		label: "labels.helpdeskOldAccount",
		bottomText: "bottomTexts.helpdeskOldAccount",
	}),
	message: optionalMessage,
});

const bugReportSchema = v.object({
	category: stringConstant("BUG_REPORT"),
	pageUrl: textFieldOptional({
		label: "labels.helpdeskBugPageUrl",
		maxLength: HELPDESK_POST.URL_MAX_LENGTH,
		validate: "url",
	}),
	message: textArea({
		label: "labels.helpdeskBugDescription",
		bottomText: "bottomTexts.helpdeskBugDescription",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
});

const questionSchema = v.object({
	category: stringConstant("QUESTION"),
	message: textArea({
		label: "labels.helpdeskQuestion",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
});

const feedbackSchema = v.object({
	category: stringConstant("FEEDBACK"),
	message: textArea({
		label: "labels.helpdeskFeedback",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
});

const otherSchema = v.object({
	category: stringConstant("OTHER"),
	message: textArea({
		label: "labels.helpdeskMessage",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
});

/** Each category's request form, by category. */
export const HELPDESK_REQUEST_SCHEMAS = {
	REQUEST_ROLE: requestRoleSchema,
	CHANGE_FRIEND_CODE: changeFriendCodeSchema,
	LINK_X_RANK: linkXRankSchema,
	MERGE_ACCOUNTS: mergeAccountsSchema,
	BUG_REPORT: bugReportSchema,
	QUESTION: questionSchema,
	FEEDBACK: feedbackSchema,
	OTHER: otherSchema,
} satisfies Record<
	HelpdeskCategory,
	v.ObjectSchema<v.ObjectEntries, undefined>
>;

/** A request filed on the site helpdesk: one of its categories' forms. */
// variant over union: it picks the form by `category`, so a failing field still comes back as that field's error
export const newSitePostSchema = v.variant("category", [
	requestRoleSchema,
	changeFriendCodeSchema,
	linkXRankSchema,
	mergeAccountsSchema,
	bugReportSchema,
	questionSchema,
	feedbackSchema,
	otherSchema,
]);

export type NewSitePost = v.InferOutput<typeof newSitePostSchema>;

export const helpdeskPostActionSchema = v.union([
	v.object({ _action: _action("CANCEL") }),
	v.object({ _action: _action("ASSIGN_TO_ME") }),
	v.object({ _action: _action("UNASSIGN") }),
	v.object({ _action: _action("RESOLVE") }),
	v.object({ _action: _action("DECLINE") }),
	v.object({ _action: _action("REOPEN") }),
	v.object({ _action: _action("ESCALATE") }),
	v.object({ _action: _action("DEESCALATE") }),
	v.object({
		_action: _action("ADD_FIRST_NOTE"),
		...sendChatMessageSchema.entries,
	}),
]);

/** Reduces a pasted link of a player page to the player's id, keeping anything else as typed. */
function pastedXRankPlayerUrlToId(value: string) {
	return value.match(/\/xsearch\/player\/(\d+)/)?.[1] ?? value.trim();
}
