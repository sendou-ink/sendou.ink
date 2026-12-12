import { beforeEach, describe, expect, test } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { wrappedAction } from "~/utils/Test";
import { action as editWidgetsAction } from "../actions/u.$identifier.edit-widgets.server";
import type { widgetsEditSchema } from "../user-page-schemas";

const action = wrappedAction<ReturnType<typeof widgetsEditSchema>>({
	action: editWidgetsAction,
	isJsonSubmission: true,
});

describe("trophies widget settings", () => {
	const userId = REGULAR_USER_TEST_ID;

	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	const saveTrophySettings = (settings: {
		favoriteTrophyIds: number[];
		hiddenTrophyIds: number[];
	}) =>
		action(
			{ widgets: [{ id: "trophies-owned", settings }] },
			{ user: "regular", params: { identifier: String(userId) } },
		);

	const storedTrophySettings = async () => {
		const widgets = await UserRepository.findStoredWidgetsByUserId(userId);

		return widgets.find((widget) => widget.id === "trophies-owned")?.settings;
	};

	test("saves a supporter's favorites without the hidden ones", async () => {
		await UserFactory.grant(userId, { patronTier: SUPPORTER_MIN_PATRON_TIER });

		await saveTrophySettings({
			favoriteTrophyIds: [1, 2, 3],
			hiddenTrophyIds: [2],
		});

		expect(await storedTrophySettings()).toEqual({
			favoriteTrophyIds: [1, 3],
			hiddenTrophyIds: [2],
		});
	});

	test("drops a non-supporter's favorites but keeps their hidden trophies", async () => {
		await saveTrophySettings({
			favoriteTrophyIds: [1, 3],
			hiddenTrophyIds: [2],
		});

		expect(await storedTrophySettings()).toEqual({
			favoriteTrophyIds: [],
			hiddenTrophyIds: [2],
		});
	});
});
