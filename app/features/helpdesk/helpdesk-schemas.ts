import * as v from "valibot";
import { sendHelpdeskChatMessageSchema } from "~/features/chat/chat-schemas";
import { maxDataUrlLength } from "~/features/img-upload/image-signature";
import { friendCodeField } from "~/features/sendouq/q-schemas";
import {
	customField,
	idConstant,
	radioGroup,
	selectDynamic,
	stringConstant,
	textArea,
	textAreaOptional,
	textField,
	textFieldOptional,
	userSearch,
} from "~/form/fields";
import { id } from "~/utils/schema";
import { HELPDESK_POST, type HelpdeskCategory } from "./helpdesk-constants";

const X_RANK_PLAYER_PAGE_URL = "https://sendou.ink/xsearch/player/";

/** The client encodes webp, or jpeg in browsers that can't encode webp. */
const HELPDESK_IMAGE_DATA_URL_PREFIX_REGEX = /^data:image\/(webp|jpeg);base64,/;

export const HELPDESK_IMAGE_MAX_DATA_URL_LENGTH = maxDataUrlLength(
	HELPDESK_POST.IMAGE_MAX_BYTES,
);

/** Fits every image at its maximum plus the rest of a request form, or of adding images to a post. */
export const NEW_POST_MAX_BODY_BYTES =
	HELPDESK_POST.IMAGES_MAX_COUNT * HELPDESK_IMAGE_MAX_DATA_URL_LENGTH + 100_000;

const imagesArray = v.pipe(
	v.array(
		v.pipe(
			v.string(),
			v.maxLength(
				HELPDESK_IMAGE_MAX_DATA_URL_LENGTH,
				"forms:errors.imageTooLarge",
			),
			v.regex(HELPDESK_IMAGE_DATA_URL_PREFIX_REGEX),
		),
	),
	v.maxLength(HELPDESK_POST.IMAGES_MAX_COUNT),
);

/** Images attached to a request as data URLs, offered on every category's form. */
const images = customField({ initialValue: [] }, imagesArray);

/** Images added to an already filed post. */
export const addPostImagesSchema = v.object({
	postId: idConstant(),
	images: customField(
		{ initialValue: [] },
		v.pipe(imagesArray, v.minLength(1)),
	),
});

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
	images,
});

const changeFriendCodeSchema = v.object({
	category: stringConstant("CHANGE_FRIEND_CODE"),
	friendCode: friendCodeField,
	message: optionalMessage,
	images,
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
	images,
});

const mergeAccountsSchema = v.object({
	category: stringConstant("MERGE_ACCOUNTS"),
	oldUser: userSearch({
		label: "labels.helpdeskOldAccount",
		bottomText: "bottomTexts.helpdeskOldAccount",
	}),
	message: optionalMessage,
	images,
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
	images,
});

const questionSchema = v.object({
	category: stringConstant("QUESTION"),
	message: textArea({
		label: "labels.helpdeskQuestion",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
	images,
});

const otherSchema = v.object({
	category: stringConstant("OTHER"),
	message: textArea({
		label: "labels.helpdeskMessage",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
	images,
});

const banAppealSchema = v.object({
	category: stringConstant("BAN_APPEAL"),
	message: textArea({
		label: "labels.helpdeskBanAppeal",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
	images,
});

const addPlayerSchema = v.object({
	category: stringConstant("ADD_PLAYER"),
	player: userSearch({
		label: "labels.helpdeskPlayerToAdd",
		bottomText: "bottomTexts.helpdeskPlayerToAdd",
	}),
	message: optionalMessage,
	images,
});

const removePlayerSchema = v.object({
	category: stringConstant("REMOVE_PLAYER"),
	/** User id of a member of the requester's team. */
	member: selectDynamic({ label: "labels.helpdeskPlayerToRemove" }),
	message: optionalMessage,
	images,
});

const changeCaptainSchema = v.object({
	category: stringConstant("CHANGE_CAPTAIN"),
	/** User id of a member of the requester's team. */
	newCaptain: selectDynamic({ label: "labels.helpdeskNewCaptain" }),
	message: optionalMessage,
	images,
});

const checkInProblemSchema = v.object({
	category: stringConstant("CHECK_IN_PROBLEM"),
	message: optionalMessage,
	images,
});

const rulesQuestionSchema = v.object({
	category: stringConstant("RULES_QUESTION"),
	message: textArea({
		label: "labels.helpdeskQuestion",
		maxLength: HELPDESK_POST.MESSAGE_MAX_LENGTH,
	}),
	images,
});

/** Each category's request form, by category. */
export const HELPDESK_REQUEST_SCHEMAS = {
	REQUEST_ROLE: requestRoleSchema,
	CHANGE_FRIEND_CODE: changeFriendCodeSchema,
	LINK_X_RANK: linkXRankSchema,
	MERGE_ACCOUNTS: mergeAccountsSchema,
	BUG_REPORT: bugReportSchema,
	QUESTION: questionSchema,
	BAN_APPEAL: banAppealSchema,
	ADD_PLAYER: addPlayerSchema,
	REMOVE_PLAYER: removePlayerSchema,
	CHANGE_CAPTAIN: changeCaptainSchema,
	CHECK_IN_PROBLEM: checkInProblemSchema,
	RULES_QUESTION: rulesQuestionSchema,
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
	otherSchema,
	banAppealSchema,
]);

/** A request filed on a tournament's helpdesk: one of its categories' forms. */
export const newTournamentPostSchema = v.variant("category", [
	addPlayerSchema,
	removePlayerSchema,
	changeCaptainSchema,
	checkInProblemSchema,
	rulesQuestionSchema,
	otherSchema,
]);

export type NewPost =
	| v.InferOutput<typeof newSitePostSchema>
	| v.InferOutput<typeof newTournamentPostSchema>;

/** {@link newTournamentPostSchema} with the tournament the request is filed on. */
export const createTournamentPostSchema = v.variant("category", [
	withTournamentId(addPlayerSchema),
	withTournamentId(removePlayerSchema),
	withTournamentId(changeCaptainSchema),
	withTournamentId(checkInProblemSchema),
	withTournamentId(rulesQuestionSchema),
	withTournamentId(otherSchema),
]);

/** A handler adding a user to the post's thread. */
export const addParticipantSchema = v.object({
	postId: idConstant(),
	userId: userSearch({
		label: "labels.helpdeskParticipant",
		bottomText: "bottomTexts.helpdeskParticipant",
	}),
});

export const removeParticipantSchema = v.object({ postId: id, userId: id });

/** The first of a post's internal notes, which creates their room. */
export const addFirstNoteSchema = v.object({
	postId: id,
	...sendHelpdeskChatMessageSchema.entries,
});

export const setPostEscalatedSchema = v.object({
	postId: id,
	isEscalated: v.boolean(),
});

/** A category's form as it is submitted on a tournament's helpdesk. */
export function withTournamentId<TEntries extends v.ObjectEntries>(schema: {
	readonly entries: TEntries;
}) {
	return v.object({ ...schema.entries, tournamentId: idConstant() });
}

/** Reduces a pasted link of a player page to the player's id, keeping anything else as typed. */
function pastedXRankPlayerUrlToId(value: string) {
	return value.match(/\/xsearch\/player\/(\d+)/)?.[1] ?? value.trim();
}
