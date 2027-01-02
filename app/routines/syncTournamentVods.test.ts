import { beforeEach, describe, expect, test, vi } from "vitest";
import { backdate } from "~/db/seed/core/backdate";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentStreamerFactory from "~/db/seed/factories/TournamentStreamerFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { TournamentSettings } from "~/db/tables-json";
import type { StreamPlatform } from "~/features/live-streams/live-streams-constants";
import { isoString } from "~/utils/dates";

const { mockGetUsersByLogin, mockGetArchiveVideos, mockFindRecentLiveStreams } =
	vi.hoisted(() => ({
		mockGetUsersByLogin: vi.fn(),
		mockGetArchiveVideos: vi.fn(),
		mockFindRecentLiveStreams: vi.fn(),
	}));

vi.mock("~/modules/twitch/vods", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/modules/twitch/vods")>();
	return {
		...actual,
		getUsersByLogin: mockGetUsersByLogin,
		getArchiveVideos: mockGetArchiveVideos,
	};
});

vi.mock("~/modules/twitch/utils.server", () => ({
	hasTwitchEnvVars: () => true,
}));

vi.mock("~/modules/youtube/vods", () => ({
	findRecentLiveStreams: mockFindRecentLiveStreams,
}));

vi.mock("~/modules/youtube/utils.server", () => ({
	hasYoutubeEnvVars: () => true,
}));

const DOUBLE_ELIMINATION: TournamentSettings["bracketProgression"] = [
	{
		name: "Main Bracket",
		type: "double_elimination",
		requiresCheckIn: false,
		settings: {},
	},
];

const TEAM_COUNT = 4;
const MATCH_START_SECONDS = 1700000000;
const SECOND_MATCH_START_SECONDS = MATCH_START_SECONDS + 1800;

const users = UserFactory.pool();

let tournamentId: number;
/** The two first round matches, backdated to the times the VODs are matched against. */
let firstMatch: { id: number; winnerTeamId: number; loserTeamId: number };
let secondMatch: { id: number; winnerTeamId: number; loserTeamId: number };
let teams: Array<{ id: number; ownerUserId: number }>;

describe("syncTournamentVods", () => {
	beforeEach(async () => {
		mockGetUsersByLogin.mockReset();
		mockGetArchiveVideos.mockReset();
		mockFindRecentLiveStreams.mockReset();
		await users.create(TEAM_COUNT);
	});

	test("player streamer gets VODs only for matches they participated in", async () => {
		await seedTournamentWithMatches();
		const player = playerOf(firstMatch.winnerTeamId);
		await seedStreamer("player_stream", player);

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-1", login: "player_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(1);
		expect(vods[0].matchId).toBe(firstMatch.id);
		expect(vods[0].userId).toBe(player);
		expect(vods[0].account).toBe("player_stream");
	});

	test.each([
		{ broadcasterType: "partner", retentionDays: 60 },
		{ broadcasterType: "affiliate", retentionDays: 14 },
		{ broadcasterType: "", retentionDays: 7 },
	])(
		"Twitch VOD of a $broadcasterType broadcaster is checked after $retentionDays days",
		async ({ broadcasterType, retentionDays }) => {
			await seedTournamentWithMatches();
			await seedStreamer("player_stream", playerOf(firstMatch.winnerTeamId));

			mockGetUsersByLogin.mockResolvedValue([
				{
					id: "twitch-1",
					login: "player_stream",
					broadcaster_type: broadcasterType,
				},
			]);
			mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);

			await runProcessOneTournament();

			const [vod] = await findAllVods();
			expect(vod.checkAfter).toEqual(
				Temporal.Instant.fromEpochMilliseconds(
					(MATCH_START_SECONDS - 600 + retentionDays * 24 * 60 * 60) * 1000,
				),
			);
		},
	);

	test("cast account in TournamentStreamer without castedMatchHistory does NOT produce VODs", async () => {
		await seedTournamentWithMatches();
		await seedStreamer("caster_stream", null);

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-c", login: "caster_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(0);
	});

	test("cast account with castedMatchHistory produces VODs for casted matches only", async () => {
		await seedTournamentWithMatches({
			castedOn: { match: "second", account: "caster_stream" },
		});

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-c", login: "caster_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(1);
		expect(vods[0].matchId).toBe(secondMatch.id);
		expect(vods[0].userId).toBeNull();
		expect(vods[0].account).toBe("caster_stream");
	});

	test("player VOD is preferred over cast VOD for same match and account", async () => {
		await seedTournamentWithMatches({
			castedOn: { match: "first", account: "dual_stream" },
		});
		const player = playerOf(firstMatch.winnerTeamId);
		await seedStreamer("dual_stream", player);

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-d", login: "dual_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(1);
		expect(vods[0].userId).toBe(player);
	});

	test("no VODs inserted when no Twitch videos match", async () => {
		await seedTournamentWithMatches({
			castedOn: { match: "first", account: "caster_stream" },
		});

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-c", login: "caster_stream" },
		]);
		// video ends well before match started
		mockGetArchiveVideos.mockResolvedValue([
			twitchVideo({
				createdAt: isoString(MATCH_START_SECONDS - 50000),
				duration: "1h0m0s",
			}),
		]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(0);
	});

	test("returns hadApiError=true when getArchiveVideos throws for a streamer", async () => {
		await seedTournamentWithMatches();
		await seedStreamer("player_stream", playerOf(firstMatch.winnerTeamId));

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-1", login: "player_stream" },
		]);
		mockGetArchiveVideos.mockRejectedValue(new Error("Twitch API down"));

		const hadApiError = await runProcessOneTournament();

		expect(hadApiError).toBe(true);
	});

	test("returns hadApiError=false when getArchiveVideos returns empty (no vods found)", async () => {
		await seedTournamentWithMatches();
		await seedStreamer("player_stream", playerOf(firstMatch.winnerTeamId));

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-1", login: "player_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([]);

		const hadApiError = await runProcessOneTournament();

		expect(hadApiError).toBe(false);
		const vods = await findAllVods();
		expect(vods).toHaveLength(0);
	});

	test("returns hadApiError=true when cast account API call fails", async () => {
		await seedTournamentWithMatches({
			castedOn: { match: "first", account: "caster_stream" },
		});

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-c", login: "caster_stream" },
		]);
		mockGetArchiveVideos.mockRejectedValue(new Error("Twitch API down"));

		const hadApiError = await runProcessOneTournament();

		expect(hadApiError).toBe(true);
	});

	test("still inserts vods from successful streamers when another streamer's API call fails", async () => {
		await seedTournamentWithMatches();
		await seedStreamer("good_stream", playerOf(firstMatch.winnerTeamId));
		await seedStreamer("bad_stream", playerOf(secondMatch.winnerTeamId));

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-g", login: "good_stream" },
			{ id: "twitch-b", login: "bad_stream" },
		]);
		mockGetArchiveVideos
			.mockResolvedValueOnce([twitchVideo()])
			.mockRejectedValueOnce(new Error("Twitch API down"));

		const hadApiError = await runProcessOneTournament();

		expect(hadApiError).toBe(true);
		const vods = await findAllVods();
		expect(vods).toHaveLength(1);
		expect(vods[0].account).toBe("good_stream");
	});

	test("YouTube player streamer gets a VOD timestamped from the stream's start", async () => {
		await seedTournamentWithMatches();
		const player = playerOf(firstMatch.winnerTeamId);
		await seedStreamer("UCplayer", player, "YOUTUBE");

		mockFindRecentLiveStreams.mockResolvedValue([youtubeStream()]);

		await runProcessOneTournament();

		expect(mockFindRecentLiveStreams).toHaveBeenCalledWith("UCplayer");
		expect(await findAllVods()).toMatchObject([
			{
				matchId: firstMatch.id,
				userId: player,
				platform: "YOUTUBE",
				account: "UCplayer",
				platformVideoId: "yt-video1",
				timestampSeconds: 600 + 180,
				viewCount: 50,
				checkAfter: null,
			},
		]);
	});

	test("YouTube stream still live during sync is matched up to now", async () => {
		await seedTournamentWithMatches();
		await seedStreamer(
			"UCplayer",
			playerOf(firstMatch.winnerTeamId),
			"YOUTUBE",
		);

		mockFindRecentLiveStreams.mockResolvedValue([
			youtubeStream({ endedAt: null }),
		]);

		await runProcessOneTournament();

		expect(await findAllVods()).toContainEqual(
			expect.objectContaining({
				matchId: firstMatch.id,
				timestampSeconds: 600 + 180,
			}),
		);
	});

	test("YouTube cast account with castedMatchHistory produces VODs for casted matches only", async () => {
		await seedTournamentWithMatches({
			castedOn: { match: "second", account: "UCcaster", platform: "YOUTUBE" },
		});

		mockFindRecentLiveStreams.mockResolvedValue([youtubeStream()]);

		await runProcessOneTournament();

		expect(await findAllVods()).toMatchObject([
			{
				matchId: secondMatch.id,
				userId: null,
				platform: "YOUTUBE",
				account: "UCcaster",
			},
		]);
		expect(mockGetUsersByLogin).not.toHaveBeenCalled();
	});

	test("player streaming on both platforms gets a VOD from each", async () => {
		await seedTournamentWithMatches();
		const player = playerOf(firstMatch.winnerTeamId);
		await seedStreamer("player_stream", player);
		await seedStreamer("UCplayer", player, "YOUTUBE");

		mockGetUsersByLogin.mockResolvedValue([
			{ id: "twitch-1", login: "player_stream" },
		]);
		mockGetArchiveVideos.mockResolvedValue([twitchVideo()]);
		mockFindRecentLiveStreams.mockResolvedValue([youtubeStream()]);

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(2);
		expect(vods).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ platform: "TWITCH", userId: player }),
				expect.objectContaining({ platform: "YOUTUBE", userId: player }),
			]),
		);
	});

	test("returns hadApiError=true when fetching a YouTube channel's streams fails", async () => {
		await seedTournamentWithMatches();
		await seedStreamer(
			"UCplayer",
			playerOf(firstMatch.winnerTeamId),
			"YOUTUBE",
		);

		mockFindRecentLiveStreams.mockRejectedValue(new Error("quota exhausted"));

		expect(await runProcessOneTournament()).toBe(true);
	});

	test("no matches with startedAt results in no processing", async () => {
		await seedTournamentWithMatches();
		await seedStreamer("player_stream", playerOf(firstMatch.winnerTeamId));

		// clear startedAt on all matches: a played match that was never started is a
		// state no production write leaves behind
		// biome-ignore lint/plugin: written rather than seeded, see above
		await db.updateTable("TournamentMatch").set({ startedAt: null }).execute();

		await runProcessOneTournament();

		const vods = await findAllVods();
		expect(vods).toHaveLength(0);
		expect(mockGetUsersByLogin).not.toHaveBeenCalled();
	});
});

describe("vodTimestampOffsetSeconds", () => {
	test.each([
		{
			why: "bracket reset",
			stageType: "double_elimination",
			roundSection: "finals",
			roundNumber: 2,
			expected: 0,
		},
		{
			why: "grand finals",
			stageType: "double_elimination",
			roundSection: "finals",
			roundNumber: 1,
			expected: 180,
		},
		{
			why: "winners round 2",
			stageType: "double_elimination",
			roundSection: "winners",
			roundNumber: 2,
			expected: 180,
		},
		{
			why: "losers round 2",
			stageType: "double_elimination",
			roundSection: "losers",
			roundNumber: 2,
			expected: 180,
		},
		{
			why: "single elimination round 2",
			stageType: "single_elimination",
			roundSection: null,
			roundNumber: 2,
			expected: 180,
		},
	] as const)("$why -> $expected s", async ({ expected, ...match }) => {
		const { vodTimestampOffsetSeconds } = await import("./syncTournamentVods");

		expect(vodTimestampOffsetSeconds(match)).toBe(expected);
	});
});

function twitchVideo({
	id = "video1",
	createdAt = isoString(MATCH_START_SECONDS - 600),
	duration = "2h0m0s",
	viewCount = 100,
} = {}) {
	return {
		id,
		created_at: createdAt,
		duration,
		view_count: viewCount,
	};
}

function youtubeStream({
	videoId = "yt-video1",
	startedAt = Temporal.Instant.fromEpochMilliseconds(
		(MATCH_START_SECONDS - 600) * 1000,
	),
	endedAt = Temporal.Instant.fromEpochMilliseconds(
		(MATCH_START_SECONDS + 2 * 60 * 60) * 1000,
	) as Temporal.Instant | null,
	viewCount = 50,
} = {}) {
	return { videoId, startedAt, endedAt, viewCount };
}

/**
 * Played out double elimination bracket of four one-player teams, first round backdated to the
 * VOD times and optionally cast. Later matches start now, far from any mocked VOD.
 */
async function seedTournamentWithMatches({
	castedOn,
}: {
	castedOn?: {
		match: "first" | "second";
		account: string;
		platform?: StreamPlatform;
	};
} = {}) {
	const tournament = await TournamentFactory.createPlayed(
		{
			authorId: users.id(1),
			bracketProgression: DOUBLE_ELIMINATION,
			minMembersPerTeam: 1,
		},
		{ teamRosters: users.ids(TEAM_COUNT).map((userId) => [userId]) },
	);
	tournamentId = tournament.id;
	teams = tournament.teams;
	[firstMatch, secondMatch] = tournament.matches;

	await backdate("TournamentMatch", firstMatch.id, {
		startedAt: Temporal.Instant.fromEpochMilliseconds(
			MATCH_START_SECONDS * 1000,
		),
	});
	await backdate("TournamentMatch", secondMatch.id, {
		startedAt: Temporal.Instant.fromEpochMilliseconds(
			SECOND_MATCH_START_SECONDS * 1000,
		),
	});

	if (castedOn) {
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: castedOn.match === "first" ? firstMatch.id : secondMatch.id,
			twitchAccount: castedOn.account,
			platform: castedOn.platform,
		});
	}
}

function playerOf(tournamentTeamId: number) {
	return teams.find((team) => team.id === tournamentTeamId)!.ownerUserId;
}

function seedStreamer(
	account: string,
	userId: number | null = null,
	platform: StreamPlatform = "TWITCH",
) {
	return TournamentStreamerFactory.create({
		tournamentId,
		platform,
		account,
		userId,
	});
}

function findAllVods() {
	return db.selectFrom("TournamentMatchVod").selectAll().execute();
}

// lazy-import so mocks are in place before the module loads
async function runProcessOneTournament() {
	const { processOneTournament } = await import("./syncTournamentVods");
	return processOneTournament(tournamentId);
}
