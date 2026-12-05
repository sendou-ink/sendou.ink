import { addMinutes, subHours } from "date-fns";
import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentBroadcastFactory from "~/db/seed/factories/TournamentBroadcastFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as DiscordAvatar from "~/features/auth/core/DiscordAvatar.server";
import { gameInk, viewState } from "~/features/broadcast/broadcast-utils";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentBracketChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import {
	createUnstartedTournament,
	CAST_ACCOUNT as STREAM_QUEUE_CAST_ACCOUNT,
} from "~/features/tournament-stream-queue/tests/fixtures";
import { avatarUrl } from "~/utils/urls";
import { BROADCAST_FINISHED_SET_SHOWN_MS } from "../broadcast-cast-constants";
import { CAST_LAYOUT } from "../broadcast-cast-layout.server";
import * as CastChannel from "./CastChannel";
import * as CastSnapshot from "./CastSnapshot.server";

const CAST_ACCOUNT = {
	platform: "TWITCH" as const,
	account: "sendouink",
	name: "sendouink",
};

const AVATAR_HASH = "a1b2c3d4";

/** Slug of the channel the stream queue fixtures' tournaments are cast on. */
const streamQueueFixtureSlug = () =>
	CastChannel.list([
		{
			platform: "TWITCH",
			account: STREAM_QUEUE_CAST_ACCOUNT,
			name: STREAM_QUEUE_CAST_ACCOUNT,
		},
	])[0].slug;

const TEAM_COUNT = 16;
const TEAM_SIZE = 4;
// in a second starting bracket
const EXTRA_TEAM_COUNT = 4;

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const casterId = () => users.id(2);
const teamRosters = () =>
	R.chunk(users.ids().slice(2, 2 + TEAM_COUNT * TEAM_SIZE), TEAM_SIZE);
const extraTeamRosters = () =>
	R.chunk(users.ids().slice(2 + TEAM_COUNT * TEAM_SIZE), TEAM_SIZE);

beforeEach(async () => {
	await users.create(2 + (TEAM_COUNT + EXTRA_TEAM_COUNT) * TEAM_SIZE);
});

describe("CastSnapshot.build", () => {
	test("gives the casters in their saved order with their settings and avatars, leaving out users no longer there", async () => {
		const { id: tournamentId } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: [CAST_ACCOUNT] },
		);
		const casterWithAvatar = await UserFactory.create({
			discordAvatar: AVATAR_HASH,
		});
		await TournamentBroadcastFactory.setCasters({
			tournamentId,
			channel: CAST_ACCOUNT,
			casters: [
				{
					userId: casterWithAvatar.id,
					vdoNinjaUrl: "https://vdo.ninja/?view=abc123",
					isAudioOnly: true,
					volume: 40,
				},
				{ userId: 999_999, vdoNinjaUrl: null, isAudioOnly: false, volume: 100 },
				{
					userId: casterId(),
					vdoNinjaUrl: null,
					isAudioOnly: false,
					volume: 100,
				},
			],
		});

		const built = await CastSnapshot.build({
			tournamentId,
			slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
		});

		expect(
			built?.snapshot.casters.map((caster) => ({
				userId: caster.userId,
				vdoNinjaUrl: caster.vdoNinjaUrl,
				isAudioOnly: caster.isAudioOnly,
				volume: caster.volume,
				avatarUrl: caster.avatarUrl,
			})),
		).toEqual([
			{
				userId: casterWithAvatar.id,
				vdoNinjaUrl: "https://vdo.ninja/?view=abc123",
				isAudioOnly: true,
				volume: 40,
				avatarUrl: avatarUrl(
					DiscordAvatar.fileNameOf({
						userId: casterWithAvatar.id,
						hash: AVATAR_HASH,
					}),
					"lg",
				),
			},
			{
				userId: casterId(),
				vdoNinjaUrl: null,
				isAudioOnly: false,
				volume: 100,
				avatarUrl: null,
			},
		]);
	});

	test("gives the casters' user page custom URLs, null for those without one", async () => {
		const { id: tournamentId } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: [CAST_ACCOUNT] },
		);
		const withCustomUrl = await UserFactory.create({
			profile: { customUrl: "bee" },
		});
		await TournamentBroadcastFactory.setCasters({
			tournamentId,
			channel: CAST_ACCOUNT,
			casters: [withCustomUrl.id, casterId()].map((userId) => ({
				userId,
				vdoNinjaUrl: null,
				isAudioOnly: false,
				volume: 100,
			})),
		});

		const built = await CastSnapshot.build({
			tournamentId,
			slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
		});

		expect(built?.snapshot.casters.map((caster) => caster.customUrl)).toEqual([
			"bee",
			null,
		]);
	});

	test.each([
		{ swapSides: false, teamIdx: 0 },
		{ swapSides: true, teamIdx: 1 },
	])(
		"spotlights the featured match's team on the left in the team scene, the second one with sides swapped ($swapSides)",
		async ({ swapSides, teamIdx }) => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			const key = { tournamentId: tournament.id, channel: CAST_ACCOUNT };
			await TournamentBroadcastFactory.take({
				...key,
				next: { scene: "team", teamPick: "left" },
				liveResults: { matchId: tournament.matchId, count: 0 },
			});
			await TournamentBroadcastFactory.setSides({
				...key,
				swapSides,
				matchId: tournament.matchId,
			});

			const built = await CastSnapshot.build({
				tournamentId: tournament.id,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});

			expect(built?.snapshot.team.live?.team.id).toBe(
				built?.snapshot.match?.teams[teamIdx]?.id,
			);
			expect(built?.snapshot.team.live?.team.id).toEqual(expect.any(Number));
		},
	);

	test("gives the featured set ended by the organizer at a tied score to the team the bracket advanced", async () => {
		const tournament = await TournamentFactory.createBroadcasting(
			{ authorId: organizerId() },
			{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
		);
		const ended = await TournamentFactory.endSets(tournament.id);
		const featuredWinnerId = ended.find(
			(endedSet) => endedSet.id === tournament.matchId,
		)?.winnerTeamId;

		const built = await CastSnapshot.build({
			tournamentId: tournament.id,
			slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
		});
		const progress = built?.snapshot.match?.progress.live;
		const winnerIdx = progress?.winner;

		expect(progress).toMatchObject({ isOver: true, scores: [0, 0] });
		expect(
			typeof winnerIdx === "number"
				? built?.snapshot.match?.teams[winnerIdx]?.id
				: null,
		).toBe(featuredWinnerId);
	});

	test.each([
		{ banCount: 0, expectedStageIds: [null, null, null] },
		{ banCount: 1, expectedStageIds: [null, null, null] },
		{ banCount: 2, expectedStageIds: [3, 4, 5] },
	])(
		"shows the maps of a ban 2 set only once both teams have banned ($banCount bans)",
		async ({ banCount, expectedStageIds }) => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{
					teamRosters: teamRosters(),
					twitchAccount: CAST_ACCOUNT.account,
					maps: {
						count: 3,
						type: "BEST_OF",
						pickBan: "BAN_2",
						list: ([1, 2, 3, 4, 5] as const).map((stageId) => ({
							mode: "SZ" as const,
							stageId,
						})),
					},
				},
			);
			for (const mapListIndex of R.range(0, banCount)) {
				await TournamentFactory.banMap({
					matchId: tournament.matchId,
					mapListIndex,
					authorId: organizerId(),
				});
			}

			const built = await CastSnapshot.build({
				tournamentId: tournament.id,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});
			const progress = built?.snapshot.match?.progress.next;

			expect(progress?.games.map((game) => game.map?.stageId ?? null)).toEqual(
				expectedStageIds,
			);
			expect(progress?.currentMap?.stageId ?? null).toBe(expectedStageIds[0]);
		},
	);

	test("shows the featured match unswapped when the sides were swapped for another match", async () => {
		const tournament = await TournamentFactory.createBroadcasting(
			{ authorId: organizerId() },
			{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
		);
		await TournamentBroadcastFactory.setSides({
			tournamentId: tournament.id,
			channel: CAST_ACCOUNT,
			swapSides: true,
			matchId: tournament.matchId + 1,
		});

		const built = await CastSnapshot.build({
			tournamentId: tournament.id,
			slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
		});

		expect(built?.snapshot.match?.id).toBe(tournament.matchId);
		expect(built?.snapshot.swapSides).toBe(false);
	});

	test.each([
		{ teamSize: TEAM_SIZE, hasPickedRoster: true },
		{ teamSize: TEAM_SIZE + 1, hasPickedRoster: false },
	])(
		"tells whether the featured match's teams of $teamSize members picked their rosters, showing their first members until they do",
		async ({ teamSize, hasPickedRoster }) => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{
					teamRosters: R.chunk(
						users.ids().slice(2, 2 + TEAM_COUNT * teamSize),
						teamSize,
					),
					twitchAccount: CAST_ACCOUNT.account,
				},
			);

			const built = await CastSnapshot.build({
				tournamentId: tournament.id,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});

			for (const team of built?.snapshot.match?.teams ?? []) {
				expect(team?.hasPickedRoster).toBe(hasPickedRoster);
				expect(team?.players).toHaveLength(TEAM_SIZE);
			}
			expect(built?.snapshot.match?.teams).toHaveLength(2);
		},
	);

	describe("the live view", () => {
		const key = (tournamentId: number) => ({
			tournamentId,
			channel: CAST_ACCOUNT,
		});
		const build = (tournamentId: number) =>
			CastSnapshot.build({
				tournamentId,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});
		const liveMatchId = (
			built: Awaited<ReturnType<typeof CastSnapshot.build>>,
		) => (built ? viewState(built.snapshot, "live").match?.id : undefined);

		/** Its featured match taken on air on the maps scene, and another set of the first round still to play. */
		const takenOnAir = async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			await TournamentBroadcastFactory.take({
				...key(tournament.id),
				next: { scene: "maps" },
				liveResults: { matchId: tournament.matchId, count: 0 },
			});
			const otherMatchId = (await tournamentFromDB(tournament.id))
				.bracketByIdx(0)!
				.data.match.find(
					(match) =>
						match.id !== tournament.matchId &&
						typeof match.opponent1?.id === "number" &&
						typeof match.opponent2?.id === "number",
				)!.id;

			return {
				tournamentId: tournament.id,
				matchId: tournament.matchId,
				otherMatchId,
			};
		};

		test("another match getting cast does not change the live view before a Take", async () => {
			const { tournamentId, matchId, otherMatchId } = await takenOnAir();
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: otherMatchId,
				twitchAccount: CAST_ACCOUNT.account,
			});
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: [otherMatchId],
				mapCount: 1,
			});

			const built = await build(tournamentId);

			expect(liveMatchId(built)).toBe(matchId);
			expect(built?.snapshot.match?.id).toBe(otherMatchId);
			expect(built?.snapshot.match?.progress.next.resultCount).toBe(1);
			expect(built?.eventChannels).toEqual(
				expect.arrayContaining([
					tournamentMatchChannel(matchId),
					tournamentMatchChannel(otherMatchId),
				]),
			);
			expect(built?.snapshot.otherMatches.map((other) => other.id)).not.toEqual(
				expect.arrayContaining([matchId]),
			);
			expect(built?.snapshot.otherMatches.map((other) => other.id)).not.toEqual(
				expect.arrayContaining([otherMatchId]),
			);
		});

		test("the match getting uncast stays on air until a Take", async () => {
			const { tournamentId, matchId } = await takenOnAir();
			await TournamentFactory.uncastMatch({ tournamentId, matchId });

			const built = await build(tournamentId);

			expect(liveMatchId(built)).toBe(matchId);
			expect(built?.snapshot.match).toBeNull();
			expect(built?.eventChannels).toContain(tournamentMatchChannel(matchId));
			expect(
				built?.snapshot.otherMatches.map((other) => other.id),
			).not.toContain(matchId);
		});

		test("colors the game on air with the ink the scanner reads while another match is cast", async () => {
			const { tournamentId, otherMatchId } = await takenOnAir();
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: otherMatchId,
				twitchAccount: CAST_ACCOUNT.account,
			});

			await BroadcastHub.applyGameSignal({
				tournamentId,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
				layout: CAST_LAYOUT,
				signal: {
					gameId: null,
					ageMs: 0,
					type: "ink",
					inks: [
						{ r: 163, g: 198, b: 67 },
						{ r: 170, g: 54, b: 161 },
					],
				},
			});

			const built = await build(tournamentId);
			expect(
				built ? gameInk(viewState(built.snapshot, "live"), "live") : null,
			).toEqual({
				key: "greenPink",
				matchId: expect.any(Number),
				resultCount: 0,
			});
		});

		test("keeps the match on air on the sides it was swapped to", async () => {
			const { tournamentId, matchId, otherMatchId } = await takenOnAir();
			await TournamentBroadcastFactory.setSides({
				...key(tournamentId),
				swapSides: true,
				matchId,
			});
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: otherMatchId,
				twitchAccount: CAST_ACCOUNT.account,
			});

			const built = await build(tournamentId);

			expect(built ? viewState(built.snapshot, "live").swapSides : null).toBe(
				true,
			);
			expect(built?.snapshot.swapSides).toBe(false);
		});

		test("a Take puts the newly cast match on air", async () => {
			const { tournamentId, otherMatchId } = await takenOnAir();
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: otherMatchId,
				twitchAccount: CAST_ACCOUNT.account,
			});
			await TournamentBroadcastFactory.take({
				...key(tournamentId),
				next: { scene: "rosters" },
				liveResults: { matchId: otherMatchId, count: 0 },
			});

			const built = await build(tournamentId);

			expect(liveMatchId(built)).toBe(otherMatchId);
			expect(built?.snapshot.onAirMatch).toBeNull();
		});

		test("has no match on air before the first Take, the featured match waiting for it", async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);

			const built = await build(tournament.id);

			expect(liveMatchId(built)).toBeUndefined();
			expect(built?.snapshot.match?.id).toBe(tournament.matchId);
			expect(built?.snapshot.onAirMatch).toEqual({
				match: null,
				swapSides: false,
			});
		});
	});

	describe("streamQueue", () => {
		const build = (tournamentId: number) =>
			CastSnapshot.build({
				tournamentId,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});
		const broadcasting = async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			const otherMatch = (await tournamentFromDB(tournament.id))
				.bracketByIdx(0)!
				.data.match.find(
					(match) =>
						match.id !== tournament.matchId &&
						typeof match.opponent1?.id === "number" &&
						typeof match.opponent2?.id === "number",
				)!;

			return { tournamentId: tournament.id, otherMatch };
		};

		test("gives the match Next match puts on stream with its teams", async () => {
			const { tournamentId, otherMatch } = await broadcasting();
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: otherMatch.id,
				twitchAccount: CAST_ACCOUNT.account,
			});
			const tournament = await tournamentFromDB(tournamentId);

			const built = await build(tournamentId);

			expect(built?.snapshot.streamQueue).toEqual({
				upNext: {
					id: otherMatch.id,
					teams: [
						{
							name: tournament.teamById(otherMatch.opponent1!.id!)!.name,
							isEstimate: false,
						},
						{
							name: tournament.teamById(otherMatch.opponent2!.id!)!.name,
							isEstimate: false,
						},
					],
				},
				queuedCount: 1,
				nextBlockedReason: null,
				stationName: null,
			});
		});

		test("estimates the teams of a match not decided yet", async () => {
			const { tournamentId } = await broadcasting();
			const secondRoundMatch = (await tournamentFromDB(tournamentId))
				.bracketByIdx(0)!
				.data.match.find(
					(match) =>
						typeof match.opponent1?.id !== "number" &&
						typeof match.opponent2?.id !== "number",
				)!;
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: secondRoundMatch.id,
				twitchAccount: CAST_ACCOUNT.account,
			});

			const built = await build(tournamentId);

			expect(built?.snapshot.streamQueue.upNext?.teams).toEqual([
				{ name: expect.any(String), isEstimate: true },
				{ name: expect.any(String), isEstimate: true },
			]);
		});

		test("has nothing up next once the queue after the on-stream match is empty", async () => {
			const { tournamentId } = await broadcasting();

			const built = await build(tournamentId);

			expect(built?.snapshot.streamQueue).toEqual({
				upNext: null,
				queuedCount: 0,
				nextBlockedReason: "EMPTY",
				stationName: null,
			});
		});

		test("leaves flagged entries and pairs whose round does not exist out of up next and the count", async () => {
			const { tournamentId, otherMatch } = await broadcasting();
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: otherMatch.id,
				twitchAccount: CAST_ACCOUNT.account,
			});
			// played off stream, which flags its entry
			await TournamentFactory.playMatches(tournamentId);
			await TournamentFactory.queuePair({
				tournamentId,
				pair: {
					bracketIdx: 0,
					roundNumber: 99,
					teamOneId: otherMatch.opponent1!.id!,
					teamTwoId: otherMatch.opponent2!.id!,
				},
				twitchAccount: CAST_ACCOUNT.account,
			});
			const { matchId: secondRoundMatchId } =
				await TournamentFactory.firstPlayableMatch(tournamentId);
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: secondRoundMatchId,
				twitchAccount: CAST_ACCOUNT.account,
			});

			const built = await build(tournamentId);

			expect(built?.snapshot.streamQueue).toMatchObject({
				upNext: { id: secondRoundMatchId },
				queuedCount: 1,
				nextBlockedReason: null,
			});
		});

		test("says none of the queued matches happen when only flagged entries are left", async () => {
			const { tournamentId, otherMatch } = await broadcasting();
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: otherMatch.id,
				twitchAccount: CAST_ACCOUNT.account,
			});
			await TournamentFactory.playMatches(tournamentId);

			const built = await build(tournamentId);

			expect(built?.snapshot.streamQueue).toEqual({
				upNext: null,
				queuedCount: 0,
				nextBlockedReason: "FLAGGED",
				stationName: null,
			});
		});

		test("says the queued matches haven't started while a queued pair waits for its bracket", async () => {
			const { id: tournamentId } = await createUnstartedTournament({
				authorId: organizerId(),
				teamRosters: teamRosters().slice(0, 4),
			});
			const [queueable] = StreamQueueBoard.queueablePairs(
				await tournamentFromDB(tournamentId),
			);
			await TournamentFactory.queuePair({
				tournamentId,
				pair: queueable.pair,
				twitchAccount: STREAM_QUEUE_CAST_ACCOUNT,
			});

			const built = await CastSnapshot.build({
				tournamentId,
				slug: streamQueueFixtureSlug(),
			});

			expect(built?.snapshot.streamQueue).toEqual({
				upNext: null,
				queuedCount: 1,
				nextBlockedReason: "NOT_STARTED",
				stationName: null,
			});
		});

		test("names the stream station playing the channel's queue, which has no Next match", async () => {
			const {
				tournamentId,
				semifinalIds: [firstId, secondId],
			} = await createStartedLanTournament({
				authorId: organizerId(),
				teamRosters: teamRosters().slice(0, 4),
				stationNames: ["Main stage"],
				autoAssign: false,
				streamAccount: STREAM_QUEUE_CAST_ACCOUNT,
			});
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: firstId,
				twitchAccount: STREAM_QUEUE_CAST_ACCOUNT,
			});
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: secondId,
				twitchAccount: STREAM_QUEUE_CAST_ACCOUNT,
			});

			const built = await CastSnapshot.build({
				tournamentId,
				slug: streamQueueFixtureSlug(),
			});

			expect(built?.snapshot.streamQueue).toMatchObject({
				upNext: { id: secondId },
				queuedCount: 1,
				stationName: "Main stage",
			});
		});
	});

	describe("otherMatches", () => {
		/** A started 16 team single elimination with its first round match 1 cast on the channel, the rest of the first round (7 sets) still to play. */
		const broadcasting = async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{ authorId: organizerId() },
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			const firstRound = (await tournamentFromDB(tournament.id))
				.bracketByIdx(0)!
				.data.match.filter(
					(match) =>
						typeof match.opponent1?.id === "number" &&
						typeof match.opponent2?.id === "number",
				);

			return {
				tournamentId: tournament.id,
				otherMatchIds: firstRound
					.map((match) => match.id)
					.filter((id) => id !== tournament.matchId),
			};
		};
		const buildCast = (tournamentId: number) =>
			CastSnapshot.build({
				tournamentId,
				slug: CastChannel.list([CAST_ACCOUNT])[0].slug,
			});
		const buildOtherMatches = async (tournamentId: number) =>
			(await buildCast(tournamentId))?.snapshot.otherMatches;

		test("lists the sets being played, 0-0 ones too, in bracket order with their scores", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: [otherMatchIds[1]],
				mapCount: 1,
			});

			const otherMatches = await buildOtherMatches(tournamentId);

			expect(
				otherMatches?.map((match) => ({ id: match.id, scores: match.scores })),
			).toEqual(
				otherMatchIds.map((id) => ({
					id,
					scores: id === otherMatchIds[1] ? [1, 0] : [0, 0],
				})),
			);
			expect(otherMatches?.[0]).toMatchObject({
				// one bracket only: no bracket name in front
				roundName: expect.not.stringContaining("·"),
				teams: [
					{ name: expect.stringMatching(/^Team /), seed: expect.any(Number) },
					{ name: expect.stringMatching(/^Team /), seed: expect.any(Number) },
				],
				winner: null,
			});
		});

		test("leaves out sets cast on another channel", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.castMatch({
				tournamentId,
				matchId: otherMatchIds[1],
				twitchAccount: "othercaster",
			});

			const otherMatches = await buildOtherMatches(tournamentId);

			expect(otherMatches?.map((match) => match.id)).toEqual(
				otherMatchIds.filter((id) => id !== otherMatchIds[1]),
			);
		});

		test("leaves out sets held back for a cast", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId: otherMatchIds[1],
				twitchAccount: "othercaster",
				isHeld: true,
			});

			const otherMatches = await buildOtherMatches(tournamentId);

			expect(otherMatches?.map((match) => match.id)).toEqual(
				otherMatchIds.filter((id) => id !== otherMatchIds[1]),
			);
		});

		test("leaves out a bracket not started yet", async () => {
			const division = (name: string) => ({
				name,
				type: "single_elimination" as const,
				requiresCheckIn: false,
				settings: { skippedRounds: ["THIRD_PLACE_MATCH" as const] },
			});
			const tournament = await TournamentFactory.createBroadcasting(
				{
					authorId: organizerId(),
					bracketProgression: [division("Alpha"), division("Beta")],
				},
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			// the second division's teams are known, so its preview has sets ready to play
			for (const memberUserIds of extraTeamRosters()) {
				await TournamentTeamFactory.create(
					{ tournamentId: tournament.id, memberUserIds },
					{ isCheckedIn: true, startingBracketIdx: 1 },
				);
			}

			const otherMatches = await buildOtherMatches(tournament.id);

			// the first division's first round but the cast set
			expect(otherMatches).toHaveLength(7);
			expect(otherMatches?.[0]?.roundName).not.toContain("·");
		});

		test("subscribes to the channels of the groups the sets being played are in", async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{
					authorId: organizerId(),
					bracketProgression: [
						{
							name: "Swiss",
							type: "swiss",
							requiresCheckIn: false,
							settings: { groupCount: 2, roundCount: 3 },
						},
					],
				},
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			const bracket = (await tournamentFromDB(tournament.id)).bracketByIdx(0)!;
			const featuredGroupId = bracket.data.match.find(
				(match) => match.id === tournament.matchId,
			)!.groupId;
			const otherGroupId = bracket.data.group.find(
				(group) => group.id !== featuredGroupId,
			)!.id;

			const built = await buildCast(tournament.id);

			expect(built?.eventChannels).toContain(
				tournamentBracketChannel({
					tournamentId: tournament.id,
					bracketIdx: 0,
					groupId: otherGroupId,
				}),
			);
		});

		test("names the bracket in front of the round when the sets are of more than one", async () => {
			const tournament = await TournamentFactory.createBroadcasting(
				{
					authorId: organizerId(),
					bracketProgression: [
						{
							name: "Pools",
							type: "round_robin",
							requiresCheckIn: false,
							settings: { teamsPerGroup: 4 },
						},
						{
							name: "Final",
							type: "single_elimination",
							requiresCheckIn: false,
							settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
							sources: [{ bracketIdx: 0, placements: [1] }],
						},
					],
				},
				{ teamRosters: teamRosters(), twitchAccount: CAST_ACCOUNT.account },
			);
			while ((await TournamentFactory.playMatches(tournament.id)).length > 0) {}
			const poolMatchIds = (await tournamentFromDB(tournament.id))
				.bracketByIdx(0)!
				.data.match.map((match) => match.id);
			for (const matchId of poolMatchIds) {
				await TournamentFactory.backdateMatch({
					matchId,
					playedAt: subHours(new Date(), 3),
				});
			}
			await TournamentFactory.startBracket(tournament.id, { bracketIdx: 1 });

			const otherMatches = await buildOtherMatches(tournament.id);

			// the final's 2 semis being played, topped up with finished pool sets
			expect(
				otherMatches?.map((match) => match.roundName?.split(" · ")[0]),
			).toEqual(["Pools", "Pools", "Pools", "Final", "Final"]);
		});

		test("keeps a finished set with its winner until 10 minutes after its last game, rebuilding then", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: [otherMatchIds[0]],
			});

			const built = await buildCast(tournamentId);

			expect(built?.snapshot.otherMatches[0]).toMatchObject({
				id: otherMatchIds[0],
				winner: expect.any(Number),
			});
			expect(built?.staleAt).toBeGreaterThan(Date.now());
			expect(built?.staleAt).toBeLessThanOrEqual(
				Date.now() + BROADCAST_FINISHED_SET_SHOWN_MS,
			);
		});

		test("leaves out a set finished more than 10 minutes ago when enough other sets are shown", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: [otherMatchIds[0]],
			});
			await TournamentFactory.backdateMatch({
				matchId: otherMatchIds[0],
				playedAt: subHours(new Date(), 1),
			});

			const built = await buildCast(tournamentId);

			expect(built?.snapshot.otherMatches.map((match) => match.id)).toEqual(
				otherMatchIds.slice(1),
			);
			expect(built?.staleAt).toBeNull();
		});

		test("tops the sets up to 5 with the most recently finished ones, however long ago", async () => {
			const { tournamentId, otherMatchIds } = await broadcasting();
			await TournamentFactory.playMatches(tournamentId, {
				matchIds: otherMatchIds,
			});
			// the later in the bracket, the more recently played
			for (const [index, matchId] of otherMatchIds.entries()) {
				await TournamentFactory.backdateMatch({
					matchId,
					playedAt: addMinutes(subHours(new Date(), 3), index * 10),
				});
			}

			const otherMatches = await buildOtherMatches(tournamentId);

			// the 3 second round sets whose teams are known are being played
			expect(otherMatches).toHaveLength(5);
			expect(
				otherMatches
					?.filter((match) => match.winner !== null)
					.map((match) => match.id),
			).toEqual(otherMatchIds.slice(-2));
		});
	});
});
