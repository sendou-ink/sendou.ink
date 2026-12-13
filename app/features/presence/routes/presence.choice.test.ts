import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { wrappedAction } from "~/utils/Test";
import * as PresenceStore from "../core/PresenceStore.server";
import type { presenceChoiceSchema } from "../presence-schemas";
import { action } from "./presence.choice";

const choiceAction = wrappedAction<typeof presenceChoiceSchema>({ action });

const users = UserFactory.pool();
const userId = () => users.id(1);

beforeEach(async () => {
	await users.create(1);
	PresenceStore.clear();
});

describe("Presence choice action", () => {
	test("saves the choice, so the next connection starts with it", async () => {
		await choiceAction({ choice: "FREE_TO_PLAY" }, { user: userId() });

		const user = await UserRepository.findLeanById(userId());
		expect(user?.presenceChoice).toBe("FREE_TO_PLAY");
	});

	test.each([
		{ from: "ONLINE", choice: "FREE_TO_PLAY" },
		{ from: "FREE_TO_PLAY", choice: "ONLINE" },
	] as const)(
		"shows a user with the site open as $choice right after picking it over $from",
		async ({ from, choice }) => {
			PresenceStore.connect(userId(), from);

			await choiceAction({ choice }, { user: userId() });

			expect(PresenceStore.statusOf(userId())).toBe(choice);
		},
	);

	test("refuses a choice that can't be picked", async () => {
		await expect(
			choiceAction({ choice: "INVISIBLE" } as never, { user: userId() }),
		).rejects.toThrow("400");
	});
});
