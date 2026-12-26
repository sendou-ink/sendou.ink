import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { withNoUser } from "~/utils/Test";
import { tournamentLandingMiddleware } from "./tournament-landing-middleware.server";

const users = UserFactory.pool();
const organizerId = () => users.id(1);

describe("tournamentLandingMiddleware", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	const locationOf = async (id: string) => {
		const response = await withNoUser(() =>
			tournamentLandingMiddleware(
				{} as StartRequestEvent,
				async () => new Response("page"),
				{ params: { id } },
			),
		);

		return response.headers.get("Location");
	};

	test("redirects to the page the tournament opens on", async () => {
		const { id } = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 1))],
		});

		expect(await locationOf(String(id))).toBe(`/to/${id}/info`);
	});

	test("leaves a draft for the page's 404", async () => {
		const { id } = await TournamentFactory.create({
			authorId: organizerId(),
			isDraft: true,
		});

		expect(await locationOf(String(id))).toBeNull();
	});

	test.each(["999999", "abc"])(
		"leaves the unknown tournament %s for the page's 404",
		async (id) => {
			expect(await locationOf(id)).toBeNull();
		},
	);
});
