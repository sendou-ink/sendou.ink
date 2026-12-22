import * as v from "valibot";
import { friendCodeField } from "~/features/sendouq/q-schemas";
import {
	datetime,
	datetimeOptional,
	image,
	numberField,
	select,
	textField,
	textFieldOptional,
	userSearch,
} from "~/form/fields";
import { BAN_REASON_MAX_LENGTH } from "./admin-constants";

const userField = userSearch({ label: "labels.user" });

/** The staff actions that need only the user they are done to. */
export const userActionSchema = v.object({ user: userField });

export const friendCodeSearchSchema = v.object({
	friendCode: friendCodeField,
});

export const chatCustomImageSearchSchema = v.object({
	customImageId: numberField({
		label: "labels.adminChatCustomImageId",
		min: 1,
	}),
});

export const migrateUserSchema = v.object({
	oldUser: userSearch({ label: "labels.adminOldUser" }),
	newUser: userSearch({
		label: "labels.adminNewUser",
		bottomText: "bottomTexts.adminMigrateNewUser",
	}),
});

export const claimPlaceholderSchema = v.object({
	placeholderUserId: numberField({
		label: "labels.adminPlaceholderUserId",
		bottomText: "bottomTexts.adminPlaceholderUserId",
		min: 1,
	}),
	user: userSearch({ label: "labels.adminClaimingUser" }),
});

export const linkPlayerSchema = v.object({
	user: userField,
	playerId: numberField({ label: "labels.adminPlayerId", min: 1 }),
});

export const updateFriendCodeSchema = v.object({
	user: userField,
	friendCode: friendCodeField,
});

export const forcePatronSchema = v.object({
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

export const refreshPlusTiersSchema = v.object({});

export const externalStreamSchema = v.object({
	name: textField({ label: "labels.name", maxLength: 64 }),
	url: textField({
		label: "labels.link",
		maxLength: 200,
		validate: "url",
	}),
	avatar: image({ label: "labels.logo", autoValidate: true }),
	startTime: datetime({ label: "labels.startTime" }),
});
