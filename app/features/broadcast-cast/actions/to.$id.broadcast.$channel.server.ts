import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import { BROADCAST_MUSIC_DEFAULT_VOLUME } from "~/features/broadcast/broadcast-constants";
import { broadcastParamsSchema } from "~/features/broadcast/broadcast-schemas";
import type {
	BroadcastMusic,
	BroadcastStoredState,
} from "~/features/broadcast/broadcast-types";
import { broadcastDashboardPage } from "~/features/broadcast/broadcast-urls";
import {
	pointProgram,
	regenerateProgramKey,
	requireBroadcastProducer,
	updateObsAudio,
} from "~/features/broadcast/broadcast-utils.server";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import * as Producer from "~/features/broadcast/core/Producer";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { defineAction } from "~/form/define-action.server";
import {
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
} from "~/utils/remix.server";
import { assertUnreachable } from "~/utils/types";
import {
	BROADCAST_DEFAULT_CASTER_VOLUME,
	CAST_PRODUCER_RULES,
} from "../broadcast-cast-constants";
import { broadcastActionSchema } from "../broadcast-cast-schemas";
import { broadcastDashboardSearchParams } from "../broadcast-cast-search-params";
import type {
	BroadcastCasterSetting,
	CastBroadcastSettings,
	CastProducerState,
} from "../broadcast-cast-types";
import * as CastChannel from "../core/CastChannel";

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

export const action = defineAction(
	{ params: broadcastParamsSchema, body: broadcastActionSchema },
	async ({ params, body }) => {
		const user = requireUser();
		const tournament = await tournamentFromDB(params.id);
		requireBroadcastProducer(tournament, user);

		const channel = notFoundIfNullish(
			CastChannel.findBySlug(tournament.ctx.castAccounts, params.channel),
		);
		const key = {
			tournamentId: tournament.ctx.id,
			channel,
			rules: CAST_PRODUCER_RULES,
		};
		const hasMatch =
			CastChannel.featuredMatchId({
				castedMatchesInfo: tournament.ctx.castedMatchesInfo,
				channel,
			}) !== null;

		const refresh = () =>
			BroadcastHub.refresh({
				tournamentId: tournament.ctx.id,
				slug: channel.slug,
			});
		/** The toast for an action based on a state the dashboard had wrong, which gets what is stored again. */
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

		switch (body._action) {
			case "SET_SCENE": {
				await editItem(body.itemId, { scene: body.scene });
				break;
			}
			case "SET_TRANSITION": {
				await editItem(body.itemId, { transition: body.transition });
				break;
			}
			case "SET_INK": {
				await BroadcastRepository.updateState({
					...key,
					patch: {
						ink: body.key
							? {
									key: body.key,
									matchId: body.matchId,
									resultCount: body.resultCount,
								}
							: null,
					},
				});
				break;
			}
			case "SET_SWAP_SIDES": {
				await BroadcastRepository.updateState({
					...key,
					patch: {
						swapSides: body.swapSides,
						swapSidesMatchId: body.matchId,
					},
				});
				break;
			}
			case "SET_BRACKET": {
				await editItem(body.itemId, { bracketIdx: body.bracketIdx ?? null });
				break;
			}
			case "SET_BRACKET_SIDE": {
				await updateProducer((state) => {
					const item = Producer.stagedItems(state).find(
						(staged) => staged.id === body.itemId,
					);
					if (!item) return null;

					return Producer.editItem(CAST_PRODUCER_RULES, state, item.id, {
						bracketSides: { ...item.bracketSides, [body.side]: body.focus },
					});
				});
				break;
			}
			case "SET_TEAM": {
				await editItem(body.itemId, { teamPick: body.teamPick });
				break;
			}
			case "SET_TEAM_SHOWCASE": {
				await editItem(body.itemId, { teamShowcase: body.teamShowcase });
				break;
			}
			case "SET_CLIP": {
				await editItem(body.itemId, { clip: body.clip ?? null });
				break;
			}
			case "SET_DURATION": {
				await editItem(body.itemId, { durationMs: body.durationMs ?? null });
				break;
			}
			case "SET_ADVANCE": {
				await editItem(body.itemId, { advance: body.advance });
				break;
			}
			case "PLAY_MUSIC": {
				await BroadcastRepository.updateProducer({
					...key,
					change: (state) => {
						const now = Date.now();

						return {
							...state,
							music: state.music
								? MusicPlayback.resume(
										MusicPlayback.withTracks(state.music, body.tracks, now),
										now,
									)
								: MusicPlayback.start({
										tracks: body.tracks,
										volume: BROADCAST_MUSIC_DEFAULT_VOLUME,
										now,
									}),
						};
					},
				});
				break;
			}
			case "SET_MUSIC_TRACKS": {
				await updateMusic((music, now) =>
					MusicPlayback.withTracks(music, body.tracks, now),
				);
				break;
			}
			case "PAUSE_MUSIC": {
				await updateMusic(MusicPlayback.pause);
				break;
			}
			case "STOP_MUSIC": {
				await BroadcastRepository.updateState({
					...key,
					patch: { music: null },
				});
				break;
			}
			case "SKIP_MUSIC": {
				await updateMusic((music, now) =>
					MusicPlayback.current(music, now)?.track.id === body.trackId
						? MusicPlayback.skip(music, now, body.direction)
						: null,
				);
				break;
			}
			case "SET_MUSIC_SHUFFLE": {
				await updateMusic((music, now) =>
					MusicPlayback.withShuffle(music, {
						isShuffled: body.isShuffled,
						seed: Math.floor(Math.random() * 2 ** 31),
						now,
					}),
				);
				break;
			}
			case "SET_MUSIC_VOLUME": {
				await updateMusic((music) => ({ ...music, volume: body.volume }));
				break;
			}
			case "ADD_TO_QUEUE": {
				await updateProducer((state) =>
					Producer.enqueue(CAST_PRODUCER_RULES, state, { hasMatch }),
				);
				break;
			}
			case "REMOVE_FROM_QUEUE": {
				await updateProducer((state) =>
					Producer.removeItem(state, body.itemId),
				);
				break;
			}
			case "MOVE_IN_QUEUE": {
				await updateProducer((state) =>
					Producer.moveItem(state, body.itemId, body.toIndex),
				);
				break;
			}
			case "TAKE": {
				const liveResults =
					body.matchId !== undefined && body.resultCount !== undefined
						? { matchId: body.matchId, count: body.resultCount }
						: null;
				let message = STALE_TAKE_MESSAGE;
				const isTaken = await BroadcastRepository.updateProducer({
					...key,
					change: (state) => {
						if (state.takeId !== body.takeId) return null;

						const now = Date.now();
						const refusal = Producer.takeRefusal(state, now);
						if (refusal) {
							message =
								refusal === "afterAutoTake"
									? TAKE_AFTER_AUTO_TAKE_MESSAGE
									: TAKE_AFTER_TAKE_MESSAGE;
							return null;
						}
						if (!Producer.canTake(CAST_PRODUCER_RULES, state, { hasMatch })) {
							message = NO_MATCH_MESSAGE;
							return null;
						}

						return Producer.take(CAST_PRODUCER_RULES, state, {
							liveResults,
							now,
							hasMatch,
							by: "producer",
						});
					},
				});
				staleToastIfFalsy(isTaken, message);
				break;
			}
			case "SHOW_RESULTS": {
				await updateProducer((state) =>
					Producer.showResults(CAST_PRODUCER_RULES, state, {
						matchId: body.matchId,
						count: body.resultCount,
					}),
				);
				break;
			}
			case "UPDATE_THEME": {
				await BroadcastRepository.updateSettings({
					...key,
					patch: {
						css: body.css ?? "",
						variables: body.variables,
						weaponImages: body.weaponImages,
					},
				});
				refresh();

				return redirect(
					broadcastDashboardSearchParams.href(
						broadcastDashboardPage({
							tournamentId: tournament.ctx.id,
							slug: channel.slug,
						}),
						{ tab: "theme" },
					),
				);
			}
			case "UPDATE_NOW_PLAYING": {
				await BroadcastRepository.updateSettings<CastBroadcastSettings>({
					...key,
					patch: { nowPlaying: body.nowPlaying ?? "" },
				});
				break;
			}
			case "UPDATE_HEADLINE": {
				await BroadcastRepository.updateSettings<CastBroadcastSettings>({
					...key,
					patch: { headline: body.headline ?? "" },
				});
				break;
			}
			case "POINT_PROGRAM": {
				await pointProgram({ ...key, userId: user.id });
				break;
			}
			case "REGENERATE_PROGRAM_KEY": {
				await regenerateProgramKey(user.id);
				break;
			}
			case "UPDATE_CASTERS": {
				const savedCasters = await storedCasters(key);

				await BroadcastRepository.updateSettings<CastBroadcastSettings>({
					...key,
					patch: {
						casters: body.casters.map((caster) => ({
							userId: caster.userId,
							vdoNinjaUrl: caster.vdoNinjaUrl,
							isAudioOnly: caster.isAudioOnly,
							volume:
								savedCasters.find((saved) => saved.userId === caster.userId)
									?.volume ?? BROADCAST_DEFAULT_CASTER_VOLUME,
						})),
					},
				});
				break;
			}
			case "UPDATE_OBS_AUDIO": {
				const hasProgram = await updateObsAudio({
					userId: user.id,
					obsAudio: body.inputName
						? {
								inputName: body.inputName,
								port: body.port,
								password: body.password,
							}
						: null,
				});
				errorToastIfFalsy(hasProgram, NO_PROGRAM_MESSAGE);
				break;
			}
			case "SET_CASTER_VOLUME": {
				const savedCasters = await storedCasters(key);
				staleToastIfFalsy(
					savedCasters.some((caster) => caster.userId === body.userId),
					STALE_CASTER_MESSAGE,
				);

				await BroadcastRepository.updateSettings<CastBroadcastSettings>({
					...key,
					patch: {
						casters: savedCasters.map((caster) =>
							caster.userId === body.userId
								? { ...caster, volume: body.volume }
								: caster,
						),
					},
				});
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		refresh();

		return null;
	},
);

async function storedCasters(
	key: Parameters<typeof BroadcastRepository.findByChannel>[0],
): Promise<BroadcastCasterSetting[]> {
	const broadcast = await BroadcastRepository.findByChannel(key);
	const settings = broadcast?.settings as
		| Partial<CastBroadcastSettings>
		| undefined;

	return settings?.casters ?? [];
}
