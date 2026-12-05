import { addHours, subMinutes } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, test } from "./helpers/playwright";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentAdminStreamPage } from "./pages/tournament/tournament-admin-stream-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentStreamsPage } from "./pages/tournament/tournament-streams-page";

const ROSTER_SIZE = 4;
const CAST_ACCOUNT = "test_cast_stream";
const STREAM_VIEWER_COUNT = 150;

test.describe("Tournament streams", () => {
	test("can set cast twitch accounts in admin", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: [dateToDatabaseTimestamp(addHours(new Date(), 2))],
		});

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		const stream = await admin.openStream();

		await stream.fillAccount(0, CAST_ACCOUNT);
		await stream.addAccountField();
		await stream.fillAccount(1, "another_cast");
		await stream.save();

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await stream.goto(tournament.id);

		// once set the channels are listed, the form behind Edit
		await expect(stream.locators.accountInputs).toHaveCount(0);
		await expect(stream.locators.castAccounts).toContainText(CAST_ACCOUNT);
		await expect(stream.locators.castAccounts).toContainText("another_cast");

		await stream.editAccounts();
		await expect(stream.accountInput(0)).toHaveValue(CAST_ACCOUNT);
		await expect(stream.accountInput(1)).toHaveValue("another_cast");
	});

	test("can view streams on bracket popover when match is in progress", async ({
		page,
		factories,
	}) => {
		const { tournament, players } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{ userId: players[0].id, viewerCount: STREAM_VIEWER_COUNT },
		]);
		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);

		await impersonate(page, NZAP_TEST_ID);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		const match = await brackets.openMatch(matches[0].id);
		// a partial score sets startedAt, making the match in progress
		await match.openTab("action");
		await match.reportResult({ mapsToReport: 1, setEnds: false });
		await match.backToBracket();

		// a participant of an in progress match is streaming
		await expect(brackets.locators.liveBadges.first()).toBeVisible();

		await brackets.locators.liveBadges.first().click();

		await expect(brackets.locators.streamPopover).toBeVisible();
		await expect(brackets.locators.streamPopoverStreams.first()).toBeVisible();
	});

	test("can view streams on streams page", async ({ page, factories }) => {
		const { tournament, players } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{ userId: players[0].id, viewerCount: STREAM_VIEWER_COUNT },
		]);
		await factories.TournamentFactory.startBracket(tournament.id);

		const streams = new TournamentStreamsPage(page);
		await streams.goto(tournament.id);

		await expect(streams.locators.streams.first()).toBeVisible();

		await expect(
			streams.viewerCount(STREAM_VIEWER_COUNT).first(),
		).toBeVisible();
	});

	test("streamer live on both platforms shows as one card with a link per platform", async ({
		page,
		factories,
	}) => {
		const { tournament, players } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{
				userId: players[0].id,
				account: "both_platforms",
				viewerCount: 100,
			},
			{
				userId: players[0].id,
				platform: "YOUTUBE",
				account: "UCbothPlatforms000000000",
				viewerCount: 50,
			},
		]);
		await factories.TournamentFactory.startBracket(tournament.id);

		const streams = new TournamentStreamsPage(page);
		await streams.goto(tournament.id);

		await expect(streams.locators.streams).toHaveCount(1);
		await expect(streams.platformLink("Twitch")).toHaveAttribute(
			"href",
			LiveStream.url({ platform: "TWITCH", account: "both_platforms" }),
		);
		await expect(streams.platformLink("YouTube")).toHaveAttribute(
			"href",
			LiveStream.url({
				platform: "YOUTUBE",
				account: "UCbothPlatforms000000000",
			}),
		);
		await expect(streams.viewerCount(150)).toBeVisible();

		await streams.locators.helpButton.click();
		await expect(streams.locators.helpDialog).toBeVisible();
	});

	test("cast stream shows on bracket when the match is on stream", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{ userId: null, account: CAST_ACCOUNT },
		]);

		await impersonate(page, NZAP_TEST_ID);

		const admin = new TournamentAdminPage(page);
		await admin.goto(tournament.id);
		const stream = await admin.openStream();
		await stream.fillAccount(0, CAST_ACCOUNT);
		await stream.save();

		const matches = await factories.TournamentFactory.startBracket(
			tournament.id,
		);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		const match = await brackets.openMatch(matches[0].id);
		await match.openTab("action");
		await match.reportResult({ mapsToReport: 1, setEnds: false });

		await match.openTab("admin");
		await match.addToStreamQueue(CAST_ACCOUNT);
		await stream.goto(tournament.id);
		await stream.nextMatch(CAST_ACCOUNT);

		await brackets.goto(tournament.id);
		await expect(brackets.locators.liveBadges.first()).toBeVisible();
	});

	test("a streamer queues a match and puts it on stream from the Stream tab", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createStartableTournament(factories);
		await factories.TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: CAST_ACCOUNT,
		});
		await factories.TournamentFactory.startBracket(tournament.id);
		const streamer = await factories.UserFactory.create();
		await factories.TournamentStaffFactory.create({
			tournamentId: tournament.id,
			userId: streamer.id,
			role: "STREAMER",
		});

		await impersonate(page, streamer.id);
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);

		// the channels are the organizers' to edit
		await expect(stream.locators.accountInputs).toHaveCount(0);

		// with nothing queued Next match says why instead
		await stream.pressBlockedNextMatch(CAST_ACCOUNT);
		await expect(stream.locators.nextMatchBlockedInfo).toBeVisible();
		await page.keyboard.press("Escape");

		await stream.addUpcoming(0, CAST_ACCOUNT);
		await stream.nextMatch(CAST_ACCOUNT);

		await expect(stream.onStreamEntry(CAST_ACCOUNT)).toBeVisible();
	});

	test("reorders the queue, lets a held match play and puts a queued match on stream", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createStartableTournament(factories, [
			"Team Alpha",
			"Team Bravo",
			"Team Charlie",
			"Team Delta",
		]);
		const [semifinal, , final] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		// the final queued before it's playable is held, the semifinal queued while playable isn't
		for (const [matchId, isHeld] of [
			[final.id, true],
			[semifinal.id, false],
		] as const) {
			await factories.TournamentFactory.queueMatch({
				tournamentId: tournament.id,
				matchId,
				twitchAccount: CAST_ACCOUNT,
				isHeld,
			});
		}

		await impersonate(page, NZAP_TEST_ID);
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);
		const entries = stream.entries(CAST_ACCOUNT);
		const heldButton = (nth: number) =>
			entries.nth(nth).getByTestId("held-button");
		await expect(heldButton(0)).toBeVisible();
		await expect(heldButton(1)).toHaveCount(0);

		await stream.moveUp(CAST_ACCOUNT, 1);
		await expect(heldButton(0)).toHaveCount(0);
		await expect(heldButton(1)).toBeVisible();

		await stream.letThemPlay(CAST_ACCOUNT, 1);
		await expect(entries.getByTestId("held-button")).toHaveCount(0);
		await expect(entries).toHaveCount(2);

		await stream.putOnStream(CAST_ACCOUNT, 0);
		await expect(stream.onStreamEntry(CAST_ACCOUNT)).toContainText("Semis");
		await expect(entries).toHaveCount(1);
		await expect(entries).not.toContainText("Semis");
	});

	test("upcoming matches show their estimated teams and filter by team and round", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createStartableTournament(factories, [
			"Team Alpha",
			"Team Bravo",
			"Team Charlie",
			"Team Delta",
		]);
		await factories.TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: CAST_ACCOUNT,
		});
		await factories.TournamentFactory.startBracket(tournament.id);

		await impersonate(page, NZAP_TEST_ID);
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);

		await expect(stream.locators.upcomingMatches).toHaveCount(3);
		// the final's teams aren't known yet, the top seeds are expected to get there
		await expect(stream.locators.estimatedTeams).toHaveText([
			"Team Alpha",
			"Team Bravo",
		]);

		await stream.locators.teamSearch.fill("charlie");
		await expect(stream.locators.upcomingMatches).toHaveCount(1);
		await expect(stream.locators.upcomingMatches).toContainText("Team Charlie");

		await stream.locators.teamSearch.fill("");
		await stream.filterRound("Finals");
		await expect(stream.locators.upcomingMatches).toHaveCount(1);
		await expect(stream.locators.estimatedTeams).toHaveCount(2);
	});
});

/** A started-but-bracketless tournament with a checked-in full roster per team name (two unnamed teams by default). */
async function createStartableTournament(
	factories: Factories,
	teamNames: Array<string | undefined> = [undefined, undefined],
) {
	const tournament = await factories.TournamentFactory.create({
		authorId: NZAP_TEST_ID,
		startTimes: [dateToDatabaseTimestamp(subMinutes(new Date(), 30))],
	});
	const players = await factories.UserFactory.createMany(
		ROSTER_SIZE * teamNames.length,
	);
	for (const [idx, name] of teamNames.entries()) {
		await factories.TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: players
					.slice(idx * ROSTER_SIZE, (idx + 1) * ROSTER_SIZE)
					.map((user) => user.id),
				...(name
					? { team: { name, prefersNotToHost: 0 as const, teamId: null } }
					: {}),
			},
			{ isCheckedIn: true },
		);
	}

	return { tournament, players };
}
