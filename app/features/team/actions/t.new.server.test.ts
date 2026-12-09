import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedAction } from "~/utils/Test";
import { action as teamIndexPageAction } from "../actions/t.new.server";
import type { createTeamSchema } from "../team-schemas";

const action = wrappedAction<typeof createTeamSchema>({
	action: teamIndexPageAction,
	isJsonSubmission: true,
});

describe("team creation", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	test("prevents creating a team with a duplicate name", async () => {
		await action({ name: "Team 1" }, { user: "regular" });
		const res = await action({ name: "Team 1" }, { user: "regular" });

		expect(res.fieldErrors.name).toBe("forms:errors.duplicateName");
	});

	test("prevents creating a team whose name is only special characters", async () => {
		const res = await action({ name: "★★★" }, { user: "regular" });

		expect(res.fieldErrors.name).toBe("forms:errors.noOnlySpecialCharacters");
	});

	test("creates a team whose name has no Latin letters", async () => {
		const res = await action({ name: "イカ墨侍" }, { user: "regular" });

		expect(res.headers.get("Location")).toBe(
			`/t/${encodeURIComponent("イカ墨侍")}`,
		);
	});

	test("prevents creating a team with a duplicate name that has no Latin letters", async () => {
		await action({ name: "イカ墨侍" }, { user: "regular" });
		const res = await action({ name: "イカ墨侍" }, { user: "regular" });

		expect(res.fieldErrors.name).toBe("forms:errors.duplicateName");
	});
});
