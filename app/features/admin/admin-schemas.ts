import * as v from "valibot";
import { validateImageSchema } from "~/features/img-upload/upload-schemas";
import { friendCodeField } from "~/features/sendouq/q-schemas";
import {
	datetime,
	datetimeOptional,
	image,
	numberField,
	select,
	stringConstant,
	textField,
	textFieldOptional,
	userSearch,
} from "~/form/fields";
import { id } from "~/utils/schema";
import { BAN_REASON_MAX_LENGTH } from "./admin-constants";

const userField = userSearch({ label: "labels.user" });

export const friendCodeSearchSchema = v.object({
	friendCode: friendCodeField,
});

export const chatCustomImageSearchSchema = v.object({
	customImageId: numberField({
		label: "labels.adminChatCustomImageId",
		min: 1,
	}),
});

const removeChatCustomImageSchema = v.object({
	_action: stringConstant("REMOVE_CHAT_CUSTOM_IMAGE"),
	customImageId: id,
});

export const migrateUserSchema = v.object({
	_action: stringConstant("MIGRATE"),
	oldUser: userSearch({ label: "labels.adminOldUser" }),
	newUser: userSearch({
		label: "labels.adminNewUser",
		bottomText: "bottomTexts.adminMigrateNewUser",
	}),
});

export const claimPlaceholderSchema = v.object({
	_action: stringConstant("CLAIM_PLACEHOLDER"),
	placeholderUserId: numberField({
		label: "labels.adminPlaceholderUserId",
		bottomText: "bottomTexts.adminPlaceholderUserId",
		min: 1,
	}),
	user: userSearch({ label: "labels.adminClaimingUser" }),
});

export const linkPlayerSchema = v.object({
	_action: stringConstant("LINK_PLAYER"),
	user: userField,
	playerId: numberField({ label: "labels.adminPlayerId", min: 1 }),
});

export const giveArtistSchema = v.object({
	_action: stringConstant("ARTIST"),
	user: userField,
});

export const giveVideoAdderSchema = v.object({
	_action: stringConstant("VIDEO_ADDER"),
	user: userField,
});

export const givePublicMapNoteAdderSchema = v.object({
	_action: stringConstant("PUBLIC_MAP_NOTE_ADDER"),
	user: userField,
});

export const giveTournamentOrganizerSchema = v.object({
	_action: stringConstant("TOURNAMENT_ORGANIZER"),
	user: userField,
});

export const giveApiAccessSchema = v.object({
	_action: stringConstant("API_ACCESS"),
	user: userField,
});

export const updateFriendCodeSchema = v.object({
	_action: stringConstant("UPDATE_FRIEND_CODE"),
	user: userField,
	friendCode: friendCodeField,
});

export const turnOffNoScreenSchema = v.object({
	_action: stringConstant("TURN_OFF_NO_SCREEN"),
	user: userField,
});

export const forcePatronSchema = v.object({
	_action: stringConstant("FORCE_PATRON"),
	user: userField,
	patronTier: select({
		label: "labels.patronTier",
		items: [
			{ value: "1", label: "options.patronTier.1" },
			{ value: "2", label: "options.patronTier.2" },
			{ value: "3", label: "options.patronTier.3" },
		],
	}),
	patronExpiresAt: datetime({ label: "labels.patronExpiresAt" }),
});

export const banUserSchema = v.object({
	_action: stringConstant("BAN_USER"),
	user: userField,
	expiresAt: datetimeOptional({
		label: "labels.banUserExpiresAt",
		bottomText: "bottomTexts.banUserExpiresAtHelp",
		min: () => new Date(),
		minMessage: "errors.dateInPast",
	}),
	reason: textFieldOptional({
		label: "labels.reason",
		maxLength: BAN_REASON_MAX_LENGTH,
	}),
});

export const unbanUserSchema = v.object({
	_action: stringConstant("UNBAN_USER"),
	user: userField,
});

export const refreshPlusTiersSchema = v.object({
	_action: stringConstant("REFRESH"),
});

export const adminActionSchema = v.union([
	migrateUserSchema,
	claimPlaceholderSchema,
	linkPlayerSchema,
	giveArtistSchema,
	giveVideoAdderSchema,
	givePublicMapNoteAdderSchema,
	giveTournamentOrganizerSchema,
	giveApiAccessSchema,
	updateFriendCodeSchema,
	turnOffNoScreenSchema,
	forcePatronSchema,
	banUserSchema,
	unbanUserSchema,
	refreshPlusTiersSchema,
	removeChatCustomImageSchema,
	...validateImageSchema.options,
]);

export const createExternalStreamSchema = v.object({
	_action: stringConstant("CREATE"),
	name: textField({ label: "labels.name", maxLength: 64 }),
	url: textField({
		label: "labels.link",
		maxLength: 200,
		validate: "url",
	}),
	avatar: image({ label: "labels.logo", autoValidate: true }),
	startTime: datetime({ label: "labels.startTime" }),
});

const deleteExternalStreamSchema = v.object({
	_action: stringConstant("DELETE"),
	id,
});

export const externalStreamActionSchema = v.union([
	createExternalStreamSchema,
	deleteExternalStreamSchema,
]);
