import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { callMutationAnswer, readQuery } from "~/utils/Test";
import * as mutations from "./voice-dashboard-mutations";
import * as queries from "./voice-dashboard-queries";

describe("voice dashboard", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	test("is not for a regular user", async () => {
		await expect(
			readQuery(() => queries.voiceDashboard(), { user: "regular" }),
		).rejects.toMatchObject({ status: 403 });
		expect(
			await callMutationAnswer(() => mutations.setVoiceDisabled(true), {
				user: "regular",
			}),
		).toMatchObject({ status: 403 });
		expect(
			await callMutationAnswer(
				() =>
					mutations.setVoiceFeatureDisabled({
						feature: "LOBBIES",
						isDisabled: true,
					}),
				{ user: "regular" },
			),
		).toMatchObject({ status: 403 });
	});
});
