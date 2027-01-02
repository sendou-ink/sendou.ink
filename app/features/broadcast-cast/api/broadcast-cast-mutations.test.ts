import * as R from "remeda";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as TournamentBroadcastFactory from "~/db/seed/factories/TournamentBroadcastFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import type { BroadcastMusicTrack } from "~/features/broadcast/broadcast-types";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import type {
	BroadcastClip,
	CastBroadcastSettings,
	CastProducerState,
} from "../broadcast-cast-types";
import * as CastChannel from "../core/CastChannel";
import * as mutations from "./broadcast-cast-mutations";

const users = UserFactory.pool();
const players = UserFactory.pool();
const organizerId = () => users.id(1);
const casterId = () => users.id(2);
const otherCasterId = () => users.id(3);

const castAccount = {
	platform: "TWITCH" as const,
	account: "sendouink",
	name: "sendouink",
};

const tracks: BroadcastMusicTrack[] = [
	{
		id: "a".repeat(32),
		durationMs: 60_000,
		title: "First",
		artist: "Band",
	},
	{
		id: "b".repeat(32),
		durationMs: 90_000,
		title: "Second",
		artist: null,
	},
];

const STARTED_AT = Temporal.Instant.from(
	"2026-11-21T12:00:00Z",
).epochMilliseconds;

type DashboardMutationName = Exclude<keyof typeof mutations, "addCastChannels">;

/** A dashboard mutation with a valid argument, called on a tournament's cast channel. */
interface DashboardCall {
	call: (tournamentId: number, user?: number) => Promise<unknown>;
	isRefusedWhenStale: boolean;
}

/**
 * Every dashboard mutation with a valid argument. `staleable` ones are refused the same based on a staged item gone on
 * air (the first Take puts item 2 on air) or a Take no longer the latest.
 */
const EVERY_MUTATION: Record<DashboardMutationName, DashboardCall> = {
	setScene: staleable(mutations.setScene, { itemId: 2, scene: "bracket" }),
	setTransition: staleable(mutations.setTransition, {
		itemId: 2,
		transition: "cut",
	}),
	setInk: dashboardCall(mutations.setInk, {
		key: "greenPink",
		matchId: 1,
		resultCount: 0,
	}),
	setSwapSides: dashboardCall(mutations.setSwapSides, {
		swapSides: true,
		matchId: 1,
	}),
	setBracket: staleable(mutations.setBracket, { itemId: 2, bracketIdx: 0 }),
	setBracketSide: staleable(mutations.setBracketSide, {
		itemId: 2,
		side: "winners",
		focus: "hidden",
	}),
	setTeam: staleable(mutations.setTeam, { itemId: 2, teamPick: "right" }),
	setTeamShowcase: staleable(mutations.setTeamShowcase, {
		itemId: 2,
		teamShowcase: "highlightedResults",
	}),
	setClip: staleable(mutations.setClip, { itemId: 2 }),
	setDuration: staleable(mutations.setDuration, { itemId: 2 }),
	setAdvance: staleable(mutations.setAdvance, { itemId: 2, advance: "take" }),
	setCasterVolume: dashboardCall(mutations.setCasterVolume, {
		userId: 1,
		volume: 50,
	}),
	setCastersMuted: dashboardCall(mutations.setCastersMuted, {
		areCastersMuted: true,
	}),
	playMusic: dashboardCall(mutations.playMusic, { tracks }),
	setMusicTracks: dashboardCall(mutations.setMusicTracks, { tracks }),
	pauseMusic: dashboardCall(mutations.pauseMusic, {}),
	stopMusic: dashboardCall(mutations.stopMusic, {}),
	skipMusic: dashboardCall(mutations.skipMusic, {
		direction: "next",
		trackId: tracks[0]!.id,
	}),
	setMusicVolume: dashboardCall(mutations.setMusicVolume, { volume: 20 }),
	setMusicVolumeUnderCasters: dashboardCall(
		mutations.setMusicVolumeUnderCasters,
		{ volume: 20 },
	),
	setMusicShuffle: dashboardCall(mutations.setMusicShuffle, {
		isShuffled: true,
	}),
	addToQueue: dashboardCall(mutations.addToQueue, {}),
	pointProgram: dashboardCall(mutations.pointProgram, {}),
	regenerateProgramKey: dashboardCall(mutations.regenerateProgramKey, {}),
	removeFromQueue: staleable(mutations.removeFromQueue, { itemId: 2 }),
	moveInQueue: staleable(mutations.moveInQueue, { itemId: 2, toIndex: 0 }),
	take: staleable(mutations.take, { takeId: 0 }),
	showResults: dashboardCall(mutations.showResults, {
		matchId: 1,
		resultCount: 0,
	}),
	updateTheme: dashboardCall(mutations.updateTheme, {
		weaponImages: "default",
		variables: {},
	}),
	updateNowPlaying: dashboardCall(mutations.updateNowPlaying, {
		nowPlaying: "Lofi Squid Beats",
	}),
	updateHeadline: dashboardCall(mutations.updateHeadline, {
		headline: "Top 8",
	}),
	updateCasters: dashboardCall(mutations.updateCasters, { casters: [] }),
	updateObsAudio: dashboardCall(mutations.updateObsAudio, {
		port: 4455,
		password: null,
		inputName: null,
	}),
};

beforeEach(async () => {
	await users.create(3);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("addCastChannels", () => {
	test("refreshes the tournament, whose match pages offer the channel's stream queue", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});

		const response = await callMutationAnswer(
			() =>
				mutations.addCastChannels({
					tournamentId,
					castAccounts: ["sendouink"],
				}),
			{ user: organizerId() },
		);

		expect(
			(response as unknown as Response).headers.get("X-Revalidate")?.split(","),
		).toContain(tournamentQueries.tournamentLayout.key);
	});
});

describe("take", () => {
	test("puts the staged scene on air", async () => {
		const tournamentId = await createTournament();

		const response = await take(tournamentId, { takeId: 0 });

		expect(response).toHaveProperty("status", 200);
		const state = await storedState(tournamentId);
		expect(state.takeId).toBe(1);
		expect(state.live.scene).toBe("game");
	});

	test("rejects a Take based on a Take that is no longer the latest", async () => {
		const tournamentId = await createTournament();
		await take(tournamentId, { takeId: 0 });

		const response = await take(tournamentId, { takeId: 0 });

		assertResponseErrored(response, "Next already went on air");
		const state = await storedState(tournamentId);
		expect(state.takeId).toBe(1);
		expect(state.live.scene).toBe("game");
	});

	test("rejects a Take right after Next went on air by itself", async () => {
		const tournamentId = await createTournament();
		await autoTake(tournamentId);

		const response = await take(tournamentId, { takeId: 1 });

		assertResponseErrored(response, "Next just went on air by itself");
		expect((await storedState(tournamentId)).takeId).toBe(1);
	});

	test("takes once the moment after an automatic Take has passed", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const tournamentId = await createTournament();
			await autoTake(tournamentId);
			vi.setSystemTime(Temporal.Now.instant().epochMilliseconds + 1_500);

			const response = await take(tournamentId, { takeId: 1 });

			expect(response).toHaveProperty("status", 200);
			expect((await storedState(tournamentId)).takeId).toBe(2);
		} finally {
			vi.useRealTimers();
		}
	});

	test("rejects a Take right after the producer's own, e.g. a held key repeating it", async () => {
		const tournamentId = await createTournament();
		await take(tournamentId, { takeId: 0 });

		const response = await take(tournamentId, { takeId: 1 });

		assertResponseErrored(response, "Next was just taken");
		expect((await storedState(tournamentId)).takeId).toBe(1);
	});

	test("a rejected Take rebuilds what is on air, in case a rebuild missed the last Take", async () => {
		const tournamentId = await createTournament();
		await take(tournamentId, { takeId: 0 });
		const refresh = vi.spyOn(BroadcastHub, "refresh");

		await take(tournamentId, { takeId: 0 });

		expect(refresh).toHaveBeenCalledWith({
			tournamentId,
			slug: castAccount.account,
		});
	});

	test("rejects a Take of a scene showing the match while none is cast", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.setScene, tournamentId, {
			itemId: 2,
			scene: "rosters",
		});

		const response = await take(tournamentId, { takeId: 0 });

		assertResponseErrored(response, "no match is cast on this channel");
		const state = await storedState(tournamentId);
		expect(state.takeId).toBe(0);
		expect(state.next.scene).toBe("rosters");
	});

	function autoTake(tournamentId: number) {
		return TournamentBroadcastFactory.take({
			tournamentId,
			channel: castAccount,
			next: {},
			by: "timer",
		});
	}
});

describe("results on air", () => {
	const TEAM_COUNT = 4;
	const TEAM_SIZE = 4;

	beforeEach(async () => {
		await players.create(TEAM_COUNT * TEAM_SIZE);
	});

	/** Its featured match taken on air with its first game's result, reported. */
	const takenWithResult = async () => {
		const tournament = await TournamentFactory.createBroadcasting(
			{ authorId: organizerId() },
			{
				teamRosters: R.chunk(players.ids(), TEAM_SIZE),
				twitchAccount: castAccount.account,
			},
		);
		await TournamentFactory.playMatches(tournament.id, {
			matchIds: [tournament.matchId],
			mapCount: 1,
		});
		await TournamentBroadcastFactory.take({
			tournamentId: tournament.id,
			channel: castAccount,
			next: { scene: "maps" },
			liveResults: { matchId: tournament.matchId, count: 1 },
		});

		return { tournamentId: tournament.id, matchId: tournament.matchId };
	};

	test("a Take from a dashboard behind on the reports does not take the score on air back", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const { tournamentId, matchId } = await takenWithResult();
			vi.setSystemTime(Temporal.Now.instant().epochMilliseconds + 5_000);

			const response = await produce(mutations.take, tournamentId, {
				takeId: 1,
				matchId,
				resultCount: 0,
			});

			expect(response).toHaveProperty("status", 200);
			const state = await storedState(tournamentId);
			expect(state.takeId).toBe(2);
			expect(state.liveResults).toEqual({ matchId, count: 1 });
		} finally {
			vi.useRealTimers();
		}
	});

	test("a Take from a dashboard showing another match than the one cast is refused", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const { tournamentId, matchId } = await takenWithResult();
			vi.setSystemTime(Temporal.Now.instant().epochMilliseconds + 5_000);

			const response = await produce(mutations.take, tournamentId, {
				takeId: 1,
				matchId: matchId + 1,
				resultCount: 0,
			});

			assertResponseErrored(response, "match cast on this channel changed");
			expect((await storedState(tournamentId)).takeId).toBe(1);
		} finally {
			vi.useRealTimers();
		}
	});

	test("Show now from a dashboard behind on the reports does not take the score on air back", async () => {
		const { tournamentId, matchId } = await takenWithResult();

		const response = await produce(mutations.showResults, tournamentId, {
			matchId,
			resultCount: 0,
		});

		expect(response).toHaveProperty("status", 200);
		expect((await storedState(tournamentId)).liveResults).toEqual({
			matchId,
			count: 1,
		});
	});

	test("Show now goes by the match on air, not one cast on the channel since", async () => {
		const { tournamentId, matchId } = await takenWithResult();
		const otherMatchId = (await tournamentFromDB(tournamentId))
			.bracketByIdx(0)!
			.data.match.find(
				(match) =>
					match.id !== matchId &&
					typeof match.opponent1?.id === "number" &&
					typeof match.opponent2?.id === "number",
			)!.id;
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: otherMatchId,
			twitchAccount: castAccount.account,
		});
		const showNow = (shownMatchId: number) =>
			produce(mutations.showResults, tournamentId, {
				matchId: shownMatchId,
				resultCount: 0,
			});

		expect(await showNow(matchId)).toHaveProperty("status", 200);
		assertResponseErrored(await showNow(otherMatchId), "isn't on air anymore");
		expect((await storedState(tournamentId)).liveResults).toEqual({
			matchId,
			count: 1,
		});
	});

	test("Show now of a match not on air is refused", async () => {
		const { tournamentId, matchId } = await takenWithResult();

		const response = await produce(mutations.showResults, tournamentId, {
			matchId: 999_999,
			resultCount: 50,
		});

		assertResponseErrored(response, "isn't on air anymore");
		expect((await storedState(tournamentId)).liveResults).toEqual({
			matchId,
			count: 1,
		});
	});
});

describe("every dashboard mutation", () => {
	test.each(Object.entries(EVERY_MUTATION))(
		"%s is only for the broadcast's producers",
		async (_name, { call }) => {
			const tournamentId = await createTournament();

			const response = await call(tournamentId, casterId());

			expect(response).toBeInstanceOf(Response);
			expect((response as Response).status).toBe(404);
		},
	);

	test.each(
		Object.entries(EVERY_MUTATION).filter(
			([, { isRefusedWhenStale }]) => isRefusedWhenStale,
		),
	)(
		"%s is refused for a staged item or Take that's not current anymore",
		async (_name, { call }) => {
			const tournamentId = await createTournament();
			await take(tournamentId, { takeId: 0 });
			const before = await storedState(tournamentId);

			const response = await call(tournamentId);

			assertResponseErrored(response);
			expect(await storedState(tournamentId)).toEqual(before);
		},
	);
});

describe("a channel not of the tournament", () => {
	test.each([
		{ name: "take", call: mutations.take, args: { takeId: 0 } },
		{
			name: "setCastersMuted",
			call: mutations.setCastersMuted,
			args: { areCastersMuted: true },
		},
		{
			name: "updateHeadline",
			call: mutations.updateHeadline,
			args: { headline: "Top 8" },
		},
	] as const)("$name answers 404 for it", async ({ call, args }) => {
		const tournamentId = await createTournament();
		const before = await storedBroadcast(tournamentId);

		const response = await callMutationAnswer(
			() =>
				(call as unknown as (input: object) => Promise<unknown>)({
					tournamentId,
					channel: "unknown",
					...args,
				}),
			{ user: organizerId() },
		);

		expect((response as Response).status).toBe(404);
		expect(await storedBroadcast(tournamentId)).toEqual(before);
	});
});

describe("updateCasters", () => {
	test("saves the casters with their VDO.ninja links, at full volume", async () => {
		const tournamentId = await createTournament();

		await updateCasters(tournamentId, [
			{
				userId: casterId(),
				vdoNinjaUrl: "https://vdo.ninja/?view=abc123",
				isAudioOnly: true,
			},
			{ userId: otherCasterId(), vdoNinjaUrl: null },
		]);

		expect((await storedSettings(tournamentId))?.casters).toEqual([
			{
				userId: casterId(),
				vdoNinjaUrl: "https://vdo.ninja/?view=abc123",
				isAudioOnly: true,
				volume: 100,
			},
			{
				userId: otherCasterId(),
				vdoNinjaUrl: null,
				isAudioOnly: false,
				volume: 100,
			},
		]);
	});

	test("keeps the volume of a caster saved again", async () => {
		const tournamentId = await createTournament();
		await updateCasters(tournamentId, [
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?view=abc123" },
		]);
		await setCasterVolume(tournamentId, { userId: casterId(), volume: 40 });

		await updateCasters(tournamentId, [
			{ userId: otherCasterId(), vdoNinjaUrl: null },
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?view=xyz" },
		]);

		expect((await storedSettings(tournamentId))?.casters).toEqual([
			{
				userId: otherCasterId(),
				vdoNinjaUrl: null,
				isAudioOnly: false,
				volume: 100,
			},
			{
				userId: casterId(),
				vdoNinjaUrl: "https://vdo.ninja/?view=xyz",
				isAudioOnly: false,
				volume: 40,
			},
		]);
	});

	test("rejects a link that isn't a VDO.ninja view link", async () => {
		const tournamentId = await createTournament();

		const response = await updateCasters(tournamentId, [
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?push=abc123" },
		]);

		expect(response).toHaveProperty("fieldErrors");
		expect((await storedSettings(tournamentId))?.casters).toBeUndefined();
	});
});

describe("setClip", () => {
	const clip: BroadcastClip = {
		id: "7-1790000000000",
		durationMs: 25_000,
		kills: 3,
		moments: ["splats", "lead"],
	};

	test("stages the clip, which times the replays scene", async () => {
		const tournamentId = await createTournament();
		await setReplays(tournamentId);

		await setClip(tournamentId, clip);

		expect(await stagedClip(tournamentId)).toEqual(clip);
	});

	test("goes back to the OBS footage without a clip", async () => {
		const tournamentId = await createTournament();
		await setReplays(tournamentId);
		await setClip(tournamentId, clip);

		await setClip(tournamentId, undefined);

		expect(await stagedClip(tournamentId)).toBeNull();
	});

	test("rejects a clip that isn't what the scanner cuts", async () => {
		const tournamentId = await createTournament();
		await setReplays(tournamentId);

		const response = await setClip(tournamentId, {
			...clip,
			moments: ["ace"],
		} as unknown as BroadcastClip);

		expect((response as Response).status).toBe(400);
		expect(await stagedClip(tournamentId)).toBeNull();
	});

	function setReplays(tournamentId: number) {
		return produce(mutations.setScene, tournamentId, {
			itemId: 2,
			scene: "replays",
		});
	}

	function setClip(tournamentId: number, staged: BroadcastClip | undefined) {
		return produce(mutations.setClip, tournamentId, {
			itemId: 2,
			...(staged ? { clip: staged } : {}),
		});
	}

	async function stagedClip(tournamentId: number) {
		const { next } = await storedState(tournamentId);

		return (next as CastProducerState).clip;
	}
});

describe("setCasterVolume", () => {
	test("changes only the caster's volume", async () => {
		const tournamentId = await createTournament();
		await updateCasters(tournamentId, [
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?view=abc123" },
			{ userId: otherCasterId(), vdoNinjaUrl: "https://vdo.ninja/?view=xyz" },
		]);

		await setCasterVolume(tournamentId, { userId: otherCasterId(), volume: 0 });

		expect(
			(await storedSettings(tournamentId))?.casters.map(
				(caster) => caster.volume,
			),
		).toEqual([100, 0]);
	});

	test("rejects the volume of a caster not on the broadcast", async () => {
		const tournamentId = await createTournament();

		const response = await setCasterVolume(tournamentId, {
			userId: casterId(),
			volume: 50,
		});

		assertResponseErrored(response, "isn't on the broadcast anymore");
	});

	test("a rejected volume rebuilds the broadcast, in case its casters are out of date", async () => {
		const tournamentId = await createTournament();
		const refresh = vi.spyOn(BroadcastHub, "refresh");

		await setCasterVolume(tournamentId, { userId: casterId(), volume: 50 });

		expect(refresh).toHaveBeenCalledWith({
			tournamentId,
			slug: castAccount.account,
		});
	});
});

describe("setCastersMuted", () => {
	test("mutes and unmutes the casters, keeping their volumes", async () => {
		const tournamentId = await createTournament();
		await updateCasters(tournamentId, [
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?view=abc123" },
		]);
		await setCasterVolume(tournamentId, { userId: casterId(), volume: 40 });

		await setCastersMuted(tournamentId, true);

		const muted = await storedSettings(tournamentId);
		expect(muted?.areCastersMuted).toBe(true);
		expect(muted?.casters[0]?.volume).toBe(40);

		await setCastersMuted(tournamentId, false);

		expect((await storedSettings(tournamentId))?.areCastersMuted).toBe(false);
	});

	test("stays on as the casters are saved again", async () => {
		const tournamentId = await createTournament();
		await setCastersMuted(tournamentId, true);

		await updateCasters(tournamentId, [
			{ userId: casterId(), vdoNinjaUrl: "https://vdo.ninja/?view=abc123" },
		]);

		expect((await storedSettings(tournamentId))?.areCastersMuted).toBe(true);
	});
});

describe("a change to an item no longer staged", () => {
	test("is rejected and rebuilds the broadcast, in case its queue is out of date", async () => {
		const tournamentId = await createTournament();
		const refresh = vi.spyOn(BroadcastHub, "refresh");

		const response = await produce(mutations.setTransition, tournamentId, {
			itemId: 999,
			transition: "cut",
		});

		assertResponseErrored(response, "isn't staged anymore");
		expect(refresh).toHaveBeenCalledWith({
			tournamentId,
			slug: castAccount.account,
		});
	});
});

describe("updateObsAudio", () => {
	test("saves how to reach the capture card in OBS with the user's URL", async () => {
		const tournamentId = await createTournament();
		await generateUrl(tournamentId);

		await updateObsAudio(tournamentId, {
			inputName: "Capture Card",
			port: 4455,
			password: "hunter2",
		});

		expect(await storedObsAudio()).toEqual({
			inputName: "Capture Card",
			port: 4455,
			password: "hunter2",
		});
	});

	test("turns it off without a capture card name", async () => {
		const tournamentId = await createTournament();
		await generateUrl(tournamentId);
		await updateObsAudio(tournamentId, {
			inputName: "Capture Card",
			port: 4455,
			password: null,
		});

		await updateObsAudio(tournamentId, {
			inputName: null,
			port: 4455,
			password: null,
		});

		expect(await storedObsAudio()).toBeNull();
	});

	test("rejects a port out of range", async () => {
		const tournamentId = await createTournament();
		await generateUrl(tournamentId);

		const response = await updateObsAudio(tournamentId, {
			inputName: "Capture Card",
			port: 70_000,
			password: null,
		});

		expect(response).toHaveProperty("fieldErrors");
		expect(await storedObsAudio()).toBeNull();
	});

	test("rejects saving before the user generated their URL", async () => {
		const tournamentId = await createTournament();

		const response = await updateObsAudio(tournamentId, {
			inputName: "Capture Card",
			port: 4455,
			password: null,
		});

		assertResponseErrored(response, "Generate your browser source URL first");
	});
});

describe("updateNowPlaying", () => {
	test("saves the now playing text", async () => {
		const tournamentId = await createTournament();

		await updateNowPlaying(tournamentId, "Lofi Squid Beats");

		expect((await storedSettings(tournamentId))?.nowPlaying).toBe(
			"Lofi Squid Beats",
		);
	});

	test("clears it without a text", async () => {
		const tournamentId = await createTournament();
		await updateNowPlaying(tournamentId, "Lofi Squid Beats");

		await updateNowPlaying(tournamentId, null);

		expect((await storedSettings(tournamentId))?.nowPlaying).toBe("");
	});
});

describe("music", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(STARTED_AT);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("plays the tracks from the start at the default volume", async () => {
		const tournamentId = await createTournament();

		await produce(mutations.playMusic, tournamentId, { tracks });

		expect((await storedState(tournamentId)).music).toEqual({
			tracks,
			startedAt: STARTED_AT,
			pausedAtMs: null,
			volume: 50,
			volumeUnderCasters: 50,
			shuffleSeed: null,
		});
	});

	test("plays on from where it was paused", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });
		vi.setSystemTime(STARTED_AT + 10_000);
		await produce(mutations.pauseMusic, tournamentId, {});
		vi.setSystemTime(STARTED_AT + 50_000);

		await produce(mutations.playMusic, tournamentId, { tracks });

		expect((await storedState(tournamentId)).music).toMatchObject({
			startedAt: STARTED_AT + 40_000,
			pausedAtMs: null,
		});
	});

	test("skips to the next track", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });
		vi.setSystemTime(STARTED_AT + 10_000);

		await produce(mutations.skipMusic, tournamentId, {
			direction: "next",
			trackId: tracks[0].id,
		});

		expect((await storedState(tournamentId)).music).toMatchObject({
			startedAt: STARTED_AT + 10_000 - 60_000,
		});
	});

	test("a skip pressed on a track no longer playing changes nothing", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });
		vi.setSystemTime(STARTED_AT + 70_000);

		await produce(mutations.skipMusic, tournamentId, {
			direction: "next",
			trackId: tracks[0].id,
		});

		expect((await storedState(tournamentId)).music).toMatchObject({
			startedAt: STARTED_AT,
		});
	});

	test("sets the volume", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });

		await produce(mutations.setMusicVolume, tournamentId, { volume: 20 });

		expect((await storedState(tournamentId)).music).toMatchObject({
			volume: 20,
		});
	});

	test("sets the volume under the casters on its own", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });

		await produce(mutations.setMusicVolumeUnderCasters, tournamentId, {
			volume: 20,
		});

		expect((await storedState(tournamentId)).music).toMatchObject({
			volume: 50,
			volumeUnderCasters: 20,
		});
	});

	test("shuffles the tracks, the track playing playing on", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });
		vi.setSystemTime(STARTED_AT + 70_000);

		await setShuffle(tournamentId, true);

		const shuffled = (await storedState(tournamentId)).music!;
		expect(shuffled.shuffleSeed).toEqual(expect.any(Number));
		expect(MusicPlayback.current(shuffled, STARTED_AT + 70_000)).toEqual(
			expect.objectContaining({ track: tracks[1], positionMs: 10_000 }),
		);
	});

	test("plays the tracks in order again with shuffle turned off", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });
		await setShuffle(tournamentId, true);

		await setShuffle(tournamentId, false);

		expect((await storedState(tournamentId)).music?.shuffleSeed).toBeNull();
	});

	test("stops", async () => {
		const tournamentId = await createTournament();
		await produce(mutations.playMusic, tournamentId, { tracks });

		await produce(mutations.stopMusic, tournamentId, {});

		expect((await storedState(tournamentId)).music).toBeNull();
	});

	test("changing the tracks of no music playing plays none", async () => {
		const tournamentId = await createTournament();

		await produce(mutations.setMusicTracks, tournamentId, { tracks });

		expect((await storedState(tournamentId)).music ?? null).toBeNull();
	});

	test("rejects a track id not of a file's contents", async () => {
		const tournamentId = await createTournament();

		const response = await produce(mutations.playMusic, tournamentId, {
			tracks: [{ ...tracks[0], id: "../../etc" }],
		});

		expect((response as Response).status).toBe(400);
		expect(
			await BroadcastRepository.findByChannel({
				tournamentId,
				channel: castAccount,
			}),
		).toBeUndefined();
	});
});

async function createTournament() {
	const { id } = await TournamentFactory.create(
		{ authorId: organizerId() },
		{ castAccounts: [castAccount] },
	);

	return id;
}

function take(tournamentId: number, { takeId }: { takeId: number }) {
	return produce(mutations.take, tournamentId, { takeId });
}

function updateCasters(
	tournamentId: number,
	casters: Array<{
		userId: number;
		vdoNinjaUrl: string | null;
		isAudioOnly?: boolean;
	}>,
) {
	return produce(mutations.updateCasters, tournamentId, {
		casters: casters.map((caster) => ({
			isAudioOnly: false,
			...caster,
		})),
	});
}

function generateUrl(tournamentId: number) {
	return produce(mutations.pointProgram, tournamentId, {});
}

async function storedObsAudio() {
	return (await BroadcastRepository.findProgram(organizerId()))?.obsAudio;
}

function updateObsAudio(
	tournamentId: number,
	obsAudio: { inputName: string | null; port: number; password: string | null },
) {
	return produce(mutations.updateObsAudio, tournamentId, obsAudio);
}

function setCasterVolume(
	tournamentId: number,
	{ userId, volume }: { userId: number; volume: number },
) {
	return produce(mutations.setCasterVolume, tournamentId, { userId, volume });
}

function setCastersMuted(tournamentId: number, areCastersMuted: boolean) {
	return produce(mutations.setCastersMuted, tournamentId, { areCastersMuted });
}

function updateNowPlaying(tournamentId: number, nowPlaying: string | null) {
	return produce(mutations.updateNowPlaying, tournamentId, { nowPlaying });
}

function setShuffle(tournamentId: number, isShuffled: boolean) {
	return produce(mutations.setMusicShuffle, tournamentId, { isShuffled });
}

/** Calls a dashboard mutation on the tournament's cast channel, as its organizer unless `user` is given. */
function produce<TInput extends { tournamentId: unknown; channel: string }>(
	mutation: (input: TInput) => Promise<unknown>,
	tournamentId: number,
	args: Omit<TInput, "tournamentId" | "channel">,
	user = organizerId(),
) {
	return callMutationAnswer(
		() =>
			mutation({
				tournamentId,
				channel: CastChannel.list([castAccount])[0].slug,
				...args,
			} as TInput),
		{ user },
	);
}

function dashboardCall<
	TInput extends { tournamentId: unknown; channel: string },
>(
	mutation: (input: TInput) => Promise<unknown>,
	args: Omit<TInput, "tournamentId" | "channel">,
): DashboardCall {
	return {
		call: (tournamentId, user) => produce(mutation, tournamentId, args, user),
		isRefusedWhenStale: false,
	};
}

function staleable<TInput extends { tournamentId: unknown; channel: string }>(
	mutation: (input: TInput) => Promise<unknown>,
	args: Omit<TInput, "tournamentId" | "channel">,
): DashboardCall {
	return { ...dashboardCall(mutation, args), isRefusedWhenStale: true };
}

function storedBroadcast(tournamentId: number) {
	return BroadcastRepository.findByChannel({
		tournamentId,
		channel: castAccount,
	});
}

async function storedState(tournamentId: number) {
	const row = await BroadcastRepository.findByChannel({
		tournamentId,
		channel: castAccount,
	});

	return row!.state;
}

async function storedSettings(tournamentId: number) {
	const row = await BroadcastRepository.findByChannel({
		tournamentId,
		channel: castAccount,
	});

	return row?.settings as CastBroadcastSettings | undefined;
}
