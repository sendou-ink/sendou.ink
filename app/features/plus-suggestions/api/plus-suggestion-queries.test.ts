import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as PlusSuggestionFactory from "~/db/seed/factories/PlusSuggestionFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import { plusSuggestionPage } from "../plus-suggestions-urls";
import * as queries from "./plus-suggestion-queries";

// suggesting is locked during a voting and impossible once no voting is scheduled
const BETWEEN_VOTINGS = Temporal.Instant.from("2026-12-10T12:00:00Z");

const users = UserFactory.pool();
const memberId = () => users.id(1);
const nonMemberId = () => users.id(2);

const suggestableTiers = (userId: number) =>
	readQuery(() => queries.suggestableTiers(), { user: userId });

describe("suggestableTiers", () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(BETWEEN_VOTINGS.epochMilliseconds);

		await UserFactory.createAdmin();
		await users.create(3);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		{ plusTier: 1, tiers: [1, 2, 3] },
		{ plusTier: 2, tiers: [2, 3] },
		{ plusTier: 3, tiers: [3] },
	])(
		"a +$plusTier member can suggest to $tiers",
		async ({ plusTier, tiers }) => {
			await UserFactory.grant(memberId(), { plusTier });

			expect(await suggestableTiers(memberId())).toEqual(tiers);
		},
	);

	test("redirects a user without a plus tier to the alert", async () => {
		const response = await suggestableTiers(nonMemberId()).catch(
			(error) => error,
		);

		expect(response.headers.get("Location")).toBe(
			plusSuggestionPage({ showAlert: true }),
		);
	});

	test("redirects a member who already suggested to the alert", async () => {
		await UserFactory.grant(memberId(), { plusTier: 1 });
		await PlusSuggestionFactory.create({
			authorId: memberId(),
			suggestedId: users.id(3),
			tier: 1,
		});

		const response = await suggestableTiers(memberId()).catch((error) => error);

		expect(response.headers.get("Location")).toBe(
			plusSuggestionPage({ showAlert: true }),
		);
	});
});
