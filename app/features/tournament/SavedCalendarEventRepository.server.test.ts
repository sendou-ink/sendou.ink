import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as SavedCalendarEventFactory from "~/db/seed/factories/SavedCalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as SavedCalendarEventRepository from "./SavedCalendarEventRepository.server";

const users = UserFactory.pool();
const saverId = () => users.id(1);
const organizerId = () => users.id(2);

describe("SavedCalendarEventRepository.findAllUpcomingByUserId", () => {
	beforeEach(async () => {
		await users.create(2);
		ShowcaseTournaments.clearCachedTournaments();
	});

	test("leaves out a saved draft tournament", async () => {
		const listed = await savedUpcomingTournament({ isDraft: false });
		await savedUpcomingTournament({ isDraft: true });

		const saved = await SavedCalendarEventRepository.findAllUpcomingByUserId(
			saverId(),
		);

		expect(saved.map((tournament) => tournament.id)).toEqual([listed.id]);
	});
});

async function savedUpcomingTournament({ isDraft }: { isDraft: boolean }) {
	const tournament = await TournamentFactory.create({
		authorId: organizerId(),
		isDraft,
		startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
	});
	await SavedCalendarEventFactory.create({
		userId: saverId(),
		tournamentId: tournament.id,
	});

	return tournament;
}
