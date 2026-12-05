import { NZAP_TEST_ID } from "~/db/seed/constants";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import {
	createTeams,
	startedTournamentTimes,
	upcomingTournamentTimes,
} from "./helpers/tournament";
import { TournamentAdminPage } from "./pages/tournament/tournament-admin-page";
import { TournamentAdminStreamPage } from "./pages/tournament/tournament-admin-stream-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentMatchPage } from "./pages/tournament/tournament-match-page";
import { TournamentStreamsPage } from "./pages/tournament/tournament-streams-page";

const STREAMER_NAME = "Streaming Stella";
const CAST_ACCOUNT = "test_cast_stream";
const STREAM_VIEWER_COUNT = 150;

test.describe("Tournament streams", () => {
	test("can set cast twitch accounts in admin", async ({ page, factories }) => {
		const tournament = await factories.TournamentFactory.create({
			authorId: NZAP_TEST_ID,
			startTimes: upcomingTournamentTimes(),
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
		const { tournament, streamer } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{ userId: streamer.id, viewerCount: STREAM_VIEWER_COUNT },
		]);
		const [match] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await playFirstMap(factories, tournament.id, match.id);

		await impersonate(page, NZAP_TEST_ID);

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		// a participant of an in progress match is streaming
		await brackets.openMatchStreams();

		await expect(brackets.matchStream(STREAMER_NAME)).toBeVisible();
	});

	test("can view streams on streams page", async ({ page, factories }) => {
		const { tournament, streamer } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{ userId: streamer.id, viewerCount: STREAM_VIEWER_COUNT },
		]);
		await factories.TournamentFactory.startBracket(tournament.id);

		const streams = new TournamentStreamsPage(page);
		await streams.goto(tournament.id);

		await expect(streams.locators.streams.first()).toBeVisible();

		await expect(
			streams.viewerCount(STREAM_VIEWER_COUNT).first(),
		).toBeVisible();
	});

	test("streams tell a viewer avoiding Splattercolor Screen whether it is banned in the match", async ({
		page,
		factories,
	}) => {
		const { tournament, streamer } = await createStartableTournament(factories);
		await factories.UserFactory.grant(streamer.id, {
			noScreen: "ENABLED",
		});
		await factories.LiveStreamFactory.replaceAll([
			{ userId: streamer.id, viewerCount: STREAM_VIEWER_COUNT },
		]);
		await factories.TournamentFactory.startBracket(tournament.id);

		const streams = new TournamentStreamsPage(page);
		await streams.goto(tournament.id);

		// only told to those who avoid it themselves
		await expect(streams.locators.streams.first()).toBeVisible();
		await isNotVisible(streams.locators.screenBannedMarks);

		await factories.UserFactory.grant(NZAP_TEST_ID, {
			noScreen: "ENABLED",
		});
		await impersonate(page, NZAP_TEST_ID);
		await streams.goto(tournament.id);

		await expect(streams.locators.screenBannedMarks).toBeVisible();
	});

	test("a cast stream tells a viewer avoiding Splattercolor Screen whether it is banned in the match on stream", async ({
		page,
		factories,
	}) => {
		const { tournament, streamer: screenAvoider } =
			await createStartableTournament(factories, {
				castAccounts: [CAST_ACCOUNT],
			});
		await factories.UserFactory.grant(screenAvoider.id, {
			noScreen: "ENABLED",
		});
		await factories.UserFactory.grant(NZAP_TEST_ID, { noScreen: "ENABLED" });
		await factories.LiveStreamFactory.replaceAll([
			{ userId: null, account: CAST_ACCOUNT },
		]);
		const [match] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await playFirstMap(factories, tournament.id, match.id);

		await impersonate(page, NZAP_TEST_ID);

		// the cast is live but shows no match yet
		const streams = new TournamentStreamsPage(page);
		await streams.goto(tournament.id);
		await expect(streams.locators.streams).toHaveCount(1);
		await isNotVisible(streams.locators.screenBannedMarks);

		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId: match.id });
		await matchPage.openTab("admin");
		await matchPage.addToStreamQueue(CAST_ACCOUNT);
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);
		await stream.nextMatch(CAST_ACCOUNT);

		await streams.goto(tournament.id);

		await expect(streams.locators.screenBannedMarks).toBeVisible();
	});

	test("streamer live on both platforms shows as one card with a link per platform", async ({
		page,
		factories,
	}) => {
		const { tournament, streamer } = await createStartableTournament(factories);
		await factories.LiveStreamFactory.replaceAll([
			{
				userId: streamer.id,
				account: "both_platforms",
				viewerCount: 100,
			},
			{
				userId: streamer.id,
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

	test("cast stream is listed in the bracket's stream popover once the match is on stream", async ({
		page,
		factories,
	}) => {
		const { tournament } = await createStartableTournament(factories, {
			castAccounts: [CAST_ACCOUNT],
		});
		await factories.LiveStreamFactory.replaceAll([
			{ userId: null, account: CAST_ACCOUNT },
		]);
		const [match] = await factories.TournamentFactory.startBracket(
			tournament.id,
		);
		await playFirstMap(factories, tournament.id, match.id);

		await impersonate(page, NZAP_TEST_ID);

		// no participant streams, so nothing to show before the match has a cast
		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);
		await expect(brackets.match(match.id)).toBeVisible();
		await isNotVisible(brackets.locators.liveBadges);

		const matchPage = new TournamentMatchPage(page);
		await matchPage.goto({ tournamentId: tournament.id, matchId: match.id });
		await matchPage.openTab("admin");
		await matchPage.addToStreamQueue(CAST_ACCOUNT);
		const stream = new TournamentAdminStreamPage(page);
		await stream.goto(tournament.id);
		await stream.nextMatch(CAST_ACCOUNT);

		await brackets.goto(tournament.id);
		await brackets.openMatchStreams();

		await expect(brackets.matchStream(CAST_ACCOUNT)).toBeVisible();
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
		const { tournament } = await createStartableTournament(factories, {
			teamNames: ["Team Alpha", "Team Bravo", "Team Charlie", "Team Delta"],
		});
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

/** A started-but-bracketless tournament of N-ZAP's with a checked-in full roster per team name (two teams named by seed by default), the first one's captain named. */
async function createStartableTournament(
	factories: Factories,
	{
		castAccounts = [],
		teamNames = [undefined, undefined],
	}: { castAccounts?: string[]; teamNames?: Array<string | undefined> } = {},
) {
	const tournament = await factories.TournamentFactory.create(
		{
			authorId: NZAP_TEST_ID,
			startTimes: startedTournamentTimes(),
		},
		{
			castAccounts: castAccounts.map((account) => ({
				platform: "TWITCH",
				account,
				name: account,
			})),
		},
	);
	const streamer = await factories.UserFactory.create({
		defaultName: STREAMER_NAME,
	});
	await createTeams(
		factories,
		tournament.id,
		teamNames.map((name, idx) => ({
			name,
			members: idx === 0 ? [streamer.id] : undefined,
		})),
	);

	return { tournament, streamer };
}

/** A partial score sets the match's start time, making it in progress. */
function playFirstMap(
	factories: Factories,
	tournamentId: number,
	matchId: number,
) {
	return factories.TournamentFactory.playMatches(tournamentId, {
		matchIds: [matchId],
		mapCount: 1,
	});
}
