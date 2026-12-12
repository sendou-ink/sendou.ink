import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedAction } from "~/utils/Test";
import { action as editUserProfileAction } from "../actions/u.$identifier.edit.server";
import type { userEditProfileBaseSchema } from "../user-page-schemas";

const action = wrappedAction<typeof userEditProfileBaseSchema>({
	action: editUserProfileAction,
	isJsonSubmission: true,
});

const DEFAULT_FIELDS = {
	bio: null,
	commissionsOpen: false,
	commissionText: null,
	country: "FI",
	customAvatar: null,
	customName: null,
	customUrl: null,
	inGameName: null,
	sensitivity: [null, null] as [null, null],
	pronouns: [null, null] as [null, null],
	newProfileEnabled: false,
};

describe("user page editing", () => {
	let userId: number;

	beforeEach(async () => {
		userId = (await UserFactory.createRegular()).id;
	});

	test("saves profile with default fields", async () => {
		const response = await action(
			{
				...DEFAULT_FIELDS,
			},
			{ user: "regular", params: { identifier: String(userId) } },
		);

		expect(response.status).toBe(302);
	});
});
