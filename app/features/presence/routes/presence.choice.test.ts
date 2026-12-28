import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { callHandler } from "~/utils/Test";
import * as PresenceStore from "../core/PresenceStore.server";
import type { PresenceChoice } from "../presence-types";
import { POST } from "./presence.choice";

const users = UserFactory.pool();
const userId = () => users.id(1);

const choose = (choice: PresenceChoice) =>
	callHandler(POST, { user: userId(), body: { choice } });

beforeEach(async () => {
	await users.create(1);
	PresenceStore.clear();
});

describe("POST /presence/choice", () => {
	test("saves the choice, so the next connection starts with it", async () => {
		await choose("FREE_TO_PLAY");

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

			await choose(choice);

			expect(PresenceStore.statusOf(userId())).toBe(choice);
		},
	);

	test("refuses a choice that can't be picked", async () => {
		await expect(choose("INVISIBLE" as never)).rejects.toThrow("400");
	});
});
