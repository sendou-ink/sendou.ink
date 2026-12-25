"use server";

import { redirect, reload } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import { BROADCAST_MUSIC_DEFAULT_VOLUME } from "~/features/broadcast/broadcast-constants";
import type {
	BroadcastMusic,
	BroadcastStoredState,
	LiveResults,
} from "~/features/broadcast/broadcast-types";
import { broadcastDashboardPage } from "~/features/broadcast/broadcast-urls";
import {
	pointProgram as pointOwnProgram,
	regenerateProgramKey as regenerateOwnProgramKey,
	requireBroadcastProducer,
	updateObsAudio as updateOwnObsAudio,
} from "~/features/broadcast/broadcast-utils.server";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import * as Producer from "~/features/broadcast/core/Producer";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { castAccountsFormSchema } from "~/features/tournament-admin/tournament-admin-staff-schemas";
import { resolvedCastAccountsSchema } from "~/features/tournament-admin/tournament-admin-staff-schemas.server";
import {
	tournamentFromDB,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { fieldErrorsFromIssues } from "~/form/parse.server";
import {
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
} from "~/utils/remix.server";
import {
	BROADCAST_DEFAULT_CASTER_VOLUME,
	CAST_PRODUCER_RULES,
} from "../broadcast-cast-constants";
import {
	broadcastCastersFormSchema,
	broadcastHeadlineFormSchema,
	broadcastNowPlayingFormSchema,
	broadcastObsAudioFormSchema,
	broadcastMutationSchemas as schemas,
} from "../broadcast-cast-schemas";
import { broadcastDashboardSearchParams } from "../broadcast-cast-search-params";
import type {
	BroadcastCasterSetting,
	CastBroadcastSettings,
	CastProducerState,
} from "../broadcast-cast-types";
import {
	landingCastChannel,
	updateCastAccounts,
} from "../broadcast-cast-utils.server";
import * as CastChannel from "../core/CastChannel";
import * as queries from "./broadcast-cast-queries";

const DASHBOARD_PAGE_KEYS = [
	queries.broadcastDashboard.key,
	queries.broadcastOwnProgram.key,
	queries.broadcastChatRooms.key,
];

const STALE_TAKE_MESSAGE =
	"Next already went on air (by itself or by another producer). Check what is live now.";
const TAKE_AFTER_AUTO_TAKE_MESSAGE =
	"Next just went on air by itself, so your Take was not used. Check what is live now.";
const TAKE_AFTER_TAKE_MESSAGE =
	"Next was just taken, so your Take was not used. Check what is live now.";
const STALE_ITEM_MESSAGE =
	"That scene isn't staged anymore. Check what is live and queued now.";
const NO_PROGRAM_MESSAGE =
	"Generate your browser source URL first, the capture card settings are saved with it.";
const STALE_CASTER_MESSAGE =
	"That caster isn't on the broadcast anymore. Check the casters in the Setup tab.";
const NO_MATCH_MESSAGE =
	"That scene shows the match's teams, but no match is cast on this channel. Pick another scene.";
const FEATURED_MATCH_CHANGED_MESSAGE =
	"The match cast on this channel changed, so your Take was not used. Check what Next shows now.";
const NOT_ON_AIR_MESSAGE =
	"That match isn't on air anymore. Check what is live now.";

/**
 * Adds cast channels to a tournament that has none yet, by an organizer of it, and opens the dashboard of the one
 * `/to/:id/broadcast` goes to.
 */
export const addCastChannels = defineFormMutation(
	castAccountsFormSchema,
	async (values, { user }) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(values.tournamentId) },
			{ for: "organizer" },
		);

		const resolved = await v.safeParseAsync(
			resolvedCastAccountsSchema({
				currentCastAccounts: tournament.ctx.castAccounts ?? [],
			}),
			values,
		);
		if (!resolved.success) {
			return fieldErrors(fieldErrorsFromIssues([...resolved.issues]));
		}

		const castAccounts = R.uniqueBy(
			[...(tournament.ctx.castAccounts ?? []), ...resolved.output.castAccounts],
			LiveStream.key,
		);
		await updateCastAccounts({ tournament, castAccounts });

		const channel = await landingCastChannel({
			tournamentId: tournament.ctx.id,
			castAccounts,
			userId: user.id,
		});
		if (!channel) {
			return reload({ revalidate: [queries.broadcastLanding.key] });
		}

		return redirect(
			broadcastDashboardPage({
				tournamentId: tournament.ctx.id,
				slug: channel.slug,
			}),
			{
				// the tournament's other pages offer its cast channels too
				revalidate: [
					...DASHBOARD_PAGE_KEYS,
					tournamentQueries.tournamentLayout.key,
				],
			},
		);
	},
);

/** Sets the scene of a staged item. */
export const setScene = defineMutation(
	schemas.setScene,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { scene: input.scene });

		return cast.refreshed();
	},
);

/** Sets the transition a staged item goes on air with. */
export const setTransition = defineMutation(
	schemas.setTransition,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { transition: input.transition });

		return cast.refreshed();
	},
);

/** Sets the in-game ink colors of the game on air, or goes back to the theme's team colors. */
export const setInk = defineMutation(
	schemas.setInk,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateState({
			...cast.key,
			patch: {
				ink: input.key
					? {
							key: input.key,
							matchId: input.matchId,
							resultCount: input.resultCount,
						}
					: null,
			},
		});

		return cast.refreshed();
	},
);

/** Swaps the sides the featured match's teams show on. */
export const setSwapSides = defineMutation(
	schemas.setSwapSides,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateState({
			...cast.key,
			patch: {
				swapSides: input.swapSides,
				swapSidesMatchId: input.matchId,
			},
		});

		return cast.refreshed();
	},
);

/** Sets the bracket a staged item's bracket scene shows. */
export const setBracket = defineMutation(
	schemas.setBracket,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { bracketIdx: input.bracketIdx ?? null });

		return cast.refreshed();
	},
);

/** Sets what one side of a staged item's bracket scene focuses on. */
export const setBracketSide = defineMutation(
	schemas.setBracketSide,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateProducer((state) => {
			const item = Producer.stagedItems(state).find(
				(staged) => staged.id === input.itemId,
			);
			if (!item) return null;

			return Producer.editItem(CAST_PRODUCER_RULES, state, item.id, {
				bracketSides: { ...item.bracketSides, [input.side]: input.focus },
			});
		});

		return cast.refreshed();
	},
);

/** Sets the team a staged item's team scene shows. */
export const setTeam = defineMutation(
	schemas.setTeam,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { teamPick: input.teamPick });

		return cast.refreshed();
	},
);

/** Sets what a staged item's team scene shows next to the mode record. */
export const setTeamShowcase = defineMutation(
	schemas.setTeamShowcase,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { teamShowcase: input.teamShowcase });

		return cast.refreshed();
	},
);

/** Sets the clip a staged item's replays scene plays, or leaves the footage to OBS. */
export const setClip = defineMutation(
	schemas.setClip,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { clip: input.clip ?? null });

		return cast.refreshed();
	},
);

/** Sets how long a staged item stays on air, or until a Take. */
export const setDuration = defineMutation(
	schemas.setDuration,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { durationMs: input.durationMs ?? null });

		return cast.refreshed();
	},
);

/** Sets what happens once a staged item's time on air is up. */
export const setAdvance = defineMutation(
	schemas.setAdvance,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.editItem(input.itemId, { advance: input.advance });

		return cast.refreshed();
	},
);

/** Plays the tracks: from the start, or on from where the music was paused. */
export const playMusic = defineMutation(
	schemas.playMusic,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateProducer({
			...cast.key,
			change: (state) => {
				const now = Date.now();

				return {
					...state,
					music: state.music
						? MusicPlayback.resume(
								MusicPlayback.withTracks(state.music, input.tracks, now),
								now,
							)
						: MusicPlayback.start({
								tracks: input.tracks,
								volume: BROADCAST_MUSIC_DEFAULT_VOLUME,
								now,
							}),
				};
			},
		});

		return cast.refreshed();
	},
);

/** Changes the tracks of the music playing (or paused), the track playing playing on. */
export const setMusicTracks = defineMutation(
	schemas.setMusicTracks,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic((music, now) =>
			MusicPlayback.withTracks(music, input.tracks, now),
		);

		return cast.refreshed();
	},
);

/** Pauses the music. */
export const pauseMusic = defineMutation(
	schemas.channel,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic(MusicPlayback.pause);

		return cast.refreshed();
	},
);

/** Stops the music, its tracks forgotten. */
export const stopMusic = defineMutation(
	schemas.channel,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateState({
			...cast.key,
			patch: { music: null },
		});

		return cast.refreshed();
	},
);

/** Skips to the next or previous track, unless the track playing is no longer the one the skip was pressed on. */
export const skipMusic = defineMutation(
	schemas.skipMusic,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic((music, now) =>
			MusicPlayback.current(music, now)?.track.id === input.trackId
				? MusicPlayback.skip(music, now, input.direction)
				: null,
		);

		return cast.refreshed();
	},
);

/** Shuffles the music's tracks, or plays them in order again. */
export const setMusicShuffle = defineMutation(
	schemas.setMusicShuffle,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic((music, now) =>
			MusicPlayback.withShuffle(music, {
				isShuffled: input.isShuffled,
				seed: Math.floor(Math.random() * 2 ** 31),
				now,
			}),
		);

		return cast.refreshed();
	},
);

/** Sets the music's volume. */
export const setMusicVolume = defineMutation(
	schemas.setMusicVolume,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic((music) => ({ ...music, volume: input.volume }));

		return cast.refreshedOverStream();
	},
);

/** Sets the music's volume while the casters talk. */
export const setMusicVolumeUnderCasters = defineMutation(
	schemas.setMusicVolume,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateMusic((music) => ({
			...music,
			volumeUnderCasters: input.volume,
		}));

		return cast.refreshedOverStream();
	},
);

/** Stages a new item at the end of the queue. */
export const addToQueue = defineMutation(
	schemas.channel,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateProducer((state) =>
			Producer.enqueue(CAST_PRODUCER_RULES, state, {
				hasMatch: cast.hasMatch,
			}),
		);

		return cast.refreshed();
	},
);

/** Removes a staged item from the queue. */
export const removeFromQueue = defineMutation(
	schemas.removeFromQueue,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateProducer((state) =>
			Producer.removeItem(state, input.itemId),
		);

		return cast.refreshed();
	},
);

/** Moves a staged item to another place in the queue. */
export const moveInQueue = defineMutation(
	schemas.moveInQueue,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await cast.updateProducer((state) =>
			Producer.moveItem(state, input.itemId, input.toIndex),
		);

		return cast.refreshed();
	},
);

/**
 * Puts next on air, unless it changed since the dashboard pressing Take saw it (taken already, by itself or another
 * producer, or the featured match changed): then an error toast tells why.
 */
export const take = defineMutation(schemas.take, async (input, { user }) => {
	const cast = await castChannelOf(input, user);
	const requested =
		input.matchId !== undefined && input.resultCount !== undefined
			? { matchId: input.matchId, count: input.resultCount }
			: null;
	const reportedCount = await reportedResultCount(requested);
	let message = STALE_TAKE_MESSAGE;
	const isTaken = await BroadcastRepository.updateProducer({
		...cast.key,
		change: (state) => {
			if (state.takeId !== input.takeId) return null;

			const now = Date.now();
			const refusal = Producer.takeRefusal(state, now);
			if (refusal) {
				message =
					refusal === "afterAutoTake"
						? TAKE_AFTER_AUTO_TAKE_MESSAGE
						: TAKE_AFTER_TAKE_MESSAGE;
				return null;
			}
			const liveResults = Producer.resultsToAir(state, {
				requested,
				matchId: cast.featuredMatchId,
				reportedCount,
			});
			if (liveResults === undefined) {
				message = FEATURED_MATCH_CHANGED_MESSAGE;
				return null;
			}
			if (
				!Producer.canTake(CAST_PRODUCER_RULES, state, {
					hasMatch: cast.hasMatch,
				})
			) {
				message = NO_MATCH_MESSAGE;
				return null;
			}

			return Producer.take(CAST_PRODUCER_RULES, state, {
				liveResults,
				now,
				hasMatch: cast.hasMatch,
				by: "producer",
			});
		},
	});
	cast.staleToastIfFalsy(isTaken, message);

	return cast.refreshed();
});

/** Shows the results reported so far of the match on air. */
export const showResults = defineMutation(
	schemas.showResults,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		const requested = { matchId: input.matchId, count: input.resultCount };
		const reportedCount = await reportedResultCount(requested);
		await cast.updateProducer((state) => {
			const liveResults = Producer.resultsToAir(state, {
				requested,
				matchId: Producer.onAirMatchId(state),
				reportedCount,
			});
			if (!liveResults) return null;

			return Producer.showResults(CAST_PRODUCER_RULES, state, liveResults);
		}, NOT_ON_AIR_MESSAGE);

		return cast.refreshed();
	},
);

/** Saves the overlay designer's theme and goes back to the dashboard's theme tab. */
export const updateTheme = defineMutation(
	schemas.updateTheme,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateSettings({
			...cast.key,
			patch: {
				css: input.css ?? "",
				variables: input.variables,
				weaponImages: input.weaponImages,
			},
		});
		cast.refresh();

		return redirect(
			broadcastDashboardSearchParams.href(
				broadcastDashboardPage({
					tournamentId: cast.key.tournamentId,
					slug: cast.key.channel.slug,
				}),
				{ tab: "theme" },
			),
			{ revalidate: DASHBOARD_PAGE_KEYS },
		);
	},
);

/** Sets the line the hold and casters scenes show as playing now. */
export const updateNowPlaying = defineFormMutation(
	broadcastNowPlayingFormSchema,
	async (values, { user }) => {
		const cast = await castChannelOf(values, user);
		await BroadcastRepository.updateSettings<CastBroadcastSettings>({
			...cast.key,
			patch: { nowPlaying: values.nowPlaying ?? "" },
		});

		return cast.refreshed();
	},
);

/** Sets the broadcast's headline. */
export const updateHeadline = defineFormMutation(
	broadcastHeadlineFormSchema,
	async (values, { user }) => {
		const cast = await castChannelOf(values, user);
		await BroadcastRepository.updateSettings<CastBroadcastSettings>({
			...cast.key,
			patch: { headline: values.headline ?? "" },
		});

		return cast.refreshed();
	},
);

/** Points the producer's OBS URL at this broadcast. */
export const pointProgram = defineMutation(
	schemas.channel,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await pointOwnProgram({ ...cast.key, userId: user.id });
		cast.refresh();

		return reload({ revalidate: [queries.broadcastOwnProgram.key] });
	},
);

/** Gives the producer's OBS URL a new key, the old URL stopping to show anything. */
export const regenerateProgramKey = defineMutation(
	schemas.channel,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await regenerateOwnProgramKey(user.id);
		cast.refresh();

		return reload({ revalidate: [queries.broadcastOwnProgram.key] });
	},
);

/** Saves the casters of the broadcast, each keeping the volume the mixer gave them. */
export const updateCasters = defineFormMutation(
	broadcastCastersFormSchema,
	async (values, { user }) => {
		const cast = await castChannelOf(values, user);
		const savedCasters = await storedCasters(cast.key);

		await BroadcastRepository.updateSettings<CastBroadcastSettings>({
			...cast.key,
			patch: {
				casters: values.casters.map((caster) => ({
					userId: caster.userId,
					vdoNinjaUrl: caster.vdoNinjaUrl,
					isAudioOnly: caster.isAudioOnly,
					volume:
						savedCasters.find((saved) => saved.userId === caster.userId)
							?.volume ?? BROADCAST_DEFAULT_CASTER_VOLUME,
				})),
			},
		});

		return cast.refreshed();
	},
);

/** Saves how the producer's OBS URL mutes the capture card while the casters talk, or stops it from doing so. */
export const updateObsAudio = defineFormMutation(
	broadcastObsAudioFormSchema,
	async (values, { user }) => {
		const cast = await castChannelOf(values, user);
		const hasProgram = await updateOwnObsAudio({
			userId: user.id,
			obsAudio: values.inputName
				? {
						inputName: values.inputName,
						port: values.port,
						password: values.password,
					}
				: null,
		});
		errorToastIfFalsy(hasProgram, NO_PROGRAM_MESSAGE);
		cast.refresh();

		return reload({ revalidate: [queries.broadcastOwnProgram.key] });
	},
);

/** Sets the volume of one of the casters in the mixer. */
export const setCasterVolume = defineMutation(
	schemas.setCasterVolume,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		const savedCasters = await storedCasters(cast.key);
		cast.staleToastIfFalsy(
			savedCasters.some((caster) => caster.userId === input.userId),
			STALE_CASTER_MESSAGE,
		);

		await BroadcastRepository.updateSettings<CastBroadcastSettings>({
			...cast.key,
			patch: {
				casters: savedCasters.map((caster) =>
					caster.userId === input.userId
						? { ...caster, volume: input.volume }
						: caster,
				),
			},
		});

		return cast.refreshedOverStream();
	},
);

/** Mutes the casters, or unmutes them. */
export const setCastersMuted = defineMutation(
	schemas.setCastersMuted,
	async (input, { user }) => {
		const cast = await castChannelOf(input, user);
		await BroadcastRepository.updateSettings<CastBroadcastSettings>({
			...cast.key,
			patch: { areCastersMuted: input.areCastersMuted },
		});

		return cast.refreshed();
	},
);

/**
 * The cast channel a dashboard mutation acts on, for a producer of its tournament, with the changes the mutations
 * make of its broadcast. Each ends with `refreshed()` or `refreshedOverStream()`: the broadcast's overlays and dashboards get the new state.
 */
async function castChannelOf(
	input: { tournamentId: number; channel: string },
	user: AuthenticatedUser,
) {
	const tournament = await tournamentFromDB(input.tournamentId);
	requireBroadcastProducer(tournament, user);

	const channel = notFoundIfNullish(
		CastChannel.findBySlug(tournament.ctx.castAccounts, input.channel),
	);
	const key = {
		tournamentId: tournament.ctx.id,
		channel,
		rules: CAST_PRODUCER_RULES,
	};
	const featuredMatchId = CastChannel.featuredMatchId({
		streamQueue: tournament.ctx.streamQueue,
		channel,
	});
	const hasMatch = featuredMatchId !== null;

	const refresh = () =>
		BroadcastHub.refresh({
			tournamentId: tournament.ctx.id,
			slug: channel.slug,
		});
	/** The toast for a mutation based on a state the dashboard had wrong, which gets what is stored again. */
	const staleToastIfFalsy = (condition: unknown, message: string) => {
		if (condition) return;

		refresh();
		errorToast(message);
	};
	const updateProducer = async (
		change: (
			state: BroadcastStoredState<CastProducerState>,
		) => BroadcastStoredState<CastProducerState> | null,
		staleMessage = STALE_ITEM_MESSAGE,
	) => {
		const isUpdated = await BroadcastRepository.updateProducer({
			...key,
			change,
		});
		staleToastIfFalsy(isUpdated, staleMessage);
	};
	/** Changes the music as `change` makes of it at the server's now, a `null` music changing nothing. */
	const updateMusic = (
		change: (music: BroadcastMusic, now: number) => BroadcastMusic | null,
	) =>
		BroadcastRepository.updateProducer({
			...key,
			change: (state) => {
				const music = state.music && change(state.music, Date.now());
				if (!music || music === state.music) return null;

				return { ...state, music };
			},
		});
	const editItem = (
		itemId: number,
		patch: Producer.ItemPatch<CastProducerState>,
	) =>
		updateProducer((state) =>
			Producer.editItem(CAST_PRODUCER_RULES, state, itemId, patch),
		);
	const refreshed = () => {
		refresh();

		return reload({ revalidate: [queries.broadcastDashboard.key] });
	};
	/** For a volume, saved many times as its fader moves: the dashboards get it over their streams, so none is built again. */
	const refreshedOverStream = () => {
		refresh();

		return reload({ revalidate: [] });
	};

	return {
		key,
		featuredMatchId,
		hasMatch,
		refresh,
		refreshed,
		refreshedOverStream,
		staleToastIfFalsy,
		updateProducer,
		updateMusic,
		editItem,
	};
}

async function reportedResultCount(requested: LiveResults | null) {
	if (!requested) return 0;

	return (
		await TournamentMatchRepository.findResultsByMatchId(requested.matchId)
	).length;
}

async function storedCasters(
	key: Parameters<typeof BroadcastRepository.findByChannel>[0],
): Promise<BroadcastCasterSetting[]> {
	const broadcast = await BroadcastRepository.findByChannel(key);
	const settings = broadcast?.settings as
		| Partial<CastBroadcastSettings>
		| undefined;

	return settings?.casters ?? [];
}
