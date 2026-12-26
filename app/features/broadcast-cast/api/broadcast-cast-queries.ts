import { query } from "@solidjs/router";
import * as v from "valibot";
import type { CastAccount } from "~/db/tables-json";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import { broadcastParamsSchema } from "~/features/broadcast/broadcast-schemas";
import type { BroadcastChannel } from "~/features/broadcast/broadcast-types";
import { broadcastDashboardPage } from "~/features/broadcast/broadcast-urls";
import { requireBroadcastProducer } from "~/features/broadcast/broadcast-utils.server";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { resolveJoinInfo } from "~/features/tournament-match/tournament-match-utils";
import { redirect } from "~/utils/http";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { CAST_LAYOUT } from "../broadcast-cast-layout.server";
import { presetKeyOf } from "../broadcast-cast-theme-presets";
import type { BroadcastBracketSide } from "../broadcast-cast-types";
import {
	findCastProgram,
	landingCastChannel,
	teamShowcases,
} from "../broadcast-cast-utils.server";
import * as BracketFocus from "../core/BracketFocus";
import * as CastChannel from "../core/CastChannel";

export type BroadcastDashboardData = Awaited<
	ReturnType<typeof broadcastDashboard>
>;

export type BroadcastOwnProgramData = Awaited<
	ReturnType<typeof broadcastOwnProgram>
>;

/**
 * `/to/:id/broadcast`: redirects to the dashboard of the channel the producer's OBS URL shows (the first channel
 * otherwise), `null` while the tournament has no cast channels.
 */
export const broadcastLanding = query(async (tournamentId: string) => {
	"use server";

	const { tournament, user } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);
	requireBroadcastProducer(tournament, user);

	const channel = await landingCastChannel({
		tournamentId: tournament.ctx.id,
		castAccounts: tournament.ctx.castAccounts,
		userId: user.id,
	});
	if (!channel) return null;

	throw redirect(
		broadcastDashboardPage({
			tournamentId: tournament.ctx.id,
			slug: channel.slug,
		}),
	);
}, "broadcastLanding");

/** The broadcast dashboard of a cast channel, for the tournament's organizers and streamers. */
export const broadcastDashboard = query(
	async (tournamentId: string, channelSlug: string) => {
		"use server";

		const { tournament, state, channel } = await producedBroadcast(
			tournamentId,
			channelSlug,
		);
		const featuredMatchId = state.match?.id ?? null;
		const featuredMatch = featuredMatchId
			? await TournamentMatchRepository.findMatchById(featuredMatchId)
			: null;

		return {
			state,
			channel,
			themePresetKey: presetKeyOf(state.settings),
			featuredMatchId,
			featuredMatchBracketIdx: featuredMatchId
				? tournament.matchIdToBracketIdx(featuredMatchId)
				: null,
			teamShowcases: (await teamShowcases(tournament)).available,
			eliminationRoundNames: eliminationRoundNames({
				tournament,
				featuredMatchId,
			}),
			joinInfo: featuredMatch
				? featuredMatchJoinInfo({ tournament, match: featuredMatch })
				: null,
		};
	},
	"broadcastDashboard",
);

/** The producer's OBS URL, what it shows and how it mutes the capture card, `null` before they generated it. */
export const broadcastOwnProgram = query(
	async (tournamentId: string, channelSlug: string) => {
		"use server";

		const { tournament, user, channel } = await producedChannel(
			tournamentId,
			channelSlug,
		);
		const broadcast = await BroadcastRepository.findByChannel({
			tournamentId: tournament.ctx.id,
			channel,
		});

		return ownProgram({ userId: user.id, broadcastId: broadcast?.id });
	},
	"broadcastOwnProgram",
);

/** The broadcast's chat room and the featured match's, for the global chat (empty for anyone else than producers). */
export const broadcastChatRooms = query(
	async (tournamentId: string, channelSlug: string) => {
		"use server";

		const produced = await producedChannel(tournamentId, channelSlug).catch(
			() => null,
		);
		if (!produced) return [];

		const broadcast = await BroadcastRepository.findByChannel({
			tournamentId: produced.tournament.ctx.id,
			channel: produced.channel,
		});
		const featuredMatchId = CastChannel.featuredMatchId({
			streamQueue: produced.tournament.ctx.streamQueue,
			channel: produced.channel,
		});
		const featuredMatch = featuredMatchId
			? await TournamentMatchRepository.findMatchById(featuredMatchId)
			: null;

		return RouteChatRooms.resolve(
			produced.user,
			[broadcast?.chatRoomId, featuredMatch?.chatRoomId]
				.filter((roomId) => typeof roomId === "number")
				.map((roomId) => ({ roomId, autoOpen: true })),
		);
	},
	"broadcastChatRooms",
);

/** What the overlay designer of a cast channel shows its scenes with: the tournament and the theme settings. */
export const broadcastDesign = query(
	async (tournamentId: string, channelSlug: string) => {
		"use server";

		const { state, channel } = await producedBroadcast(
			tournamentId,
			channelSlug,
		);

		return { channel, tournament: state.tournament, settings: state.settings };
	},
	"broadcastDesign",
);

/** The program (the overlay OBS shows) of a cast channel, for its producers. */
export const broadcastChannelProgram = query(
	async (tournamentId: string, channelSlug: string) => {
		"use server";

		const { tournament, state } = await producedBroadcast(
			tournamentId,
			channelSlug,
		);

		return { tournamentId: tournament.ctx.id, slug: channelSlug, state };
	},
	"broadcastChannelProgram",
);

/**
 * A user's OBS URL (`/broadcast/program?key=`), showing the broadcast it is pointed at. Its secret key is an argument,
 * so in the URL of this query's requests too, as it is in the page's.
 */
export const broadcastProgram = query(async (programKey: string | null) => {
	"use server";

	const validKey = notFoundIfNullish(
		v.is(programKeySchema, programKey) ? programKey : null,
	);
	const program = notFoundIfNullish(await findCastProgram(validKey));

	const built = program.broadcast
		? await BroadcastHub.buildState({
				...program.broadcast,
				layout: CAST_LAYOUT,
			})
		: null;

	return {
		programKey: validKey,
		obsAudio: program.obsAudio,
		broadcast: built ? program.broadcast : null,
		state: built?.state ?? null,
	};
}, "broadcastProgram");

const programKeySchema = v.pipe(v.string(), v.minLength(1), v.maxLength(100));

/** The tournament and the cast channel of the slug, 404 unless the user is one of the tournament's producers. */
async function producedChannel(tournamentId: string, channelSlug: string) {
	const { tournament, user } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);
	requireBroadcastProducer(tournament, user);
	const { channel: slug } = parseParams({
		params: { id: tournamentId, channel: channelSlug },
		schema: broadcastParamsSchema,
	});

	return {
		tournament,
		user,
		channel: notFoundIfNullish(
			CastChannel.findBySlug(tournament.ctx.castAccounts, slug),
		),
	};
}

/** {@link producedChannel} with the broadcast's state as its overlays show it. */
async function producedBroadcast(tournamentId: string, channelSlug: string) {
	const { tournament, user } = await producedChannel(tournamentId, channelSlug);

	const { state, channel } = notFoundIfNullish(
		await BroadcastHub.buildState({
			tournamentId: tournament.ctx.id,
			slug: channelSlug,
			layout: CAST_LAYOUT,
		}),
	);

	return { tournament, user, state, channel };
}

async function ownProgram({
	userId,
	broadcastId,
}: {
	userId: number;
	broadcastId: number | undefined;
}) {
	const program = await BroadcastRepository.findProgram(userId);
	if (!program) return null;

	const isShowingThis =
		program.broadcastId !== null && program.broadcastId === broadcastId;

	return {
		programKey: program.programKey,
		isShowingThis,
		/** The other broadcast the URL shows, `null` when it shows this one or none. */
		showing:
			!isShowingThis &&
			program.tournamentName &&
			program.platform &&
			program.account
				? {
						tournamentName: program.tournamentName,
						channelName: channelName({
							castAccounts: program.tournamentCastAccounts,
							channel: { platform: program.platform, account: program.account },
						}),
					}
				: null,
		obsAudio: program.obsAudio,
	};
}

function channelName({
	castAccounts,
	channel,
}: {
	castAccounts: CastAccount[] | null;
	channel: Pick<BroadcastChannel, "platform" | "account">;
}) {
	return (
		CastChannel.list(castAccounts).find((candidate) =>
			LiveStream.isSameAccount(candidate, channel),
		)?.name ?? channel.account
	);
}

/** Names of the rounds of each side of the elimination brackets the bracket scene can show, by bracket index. */
function eliminationRoundNames({
	tournament,
	featuredMatchId,
}: {
	tournament: Tournament;
	featuredMatchId: number | null;
}) {
	const result: Record<
		number,
		Record<BroadcastBracketSide["type"], string[]>
	> = {};
	for (const idx of BracketFocus.showableBracketIdxs(tournament)) {
		const bracket = tournament.bracketByIdx(idx);
		if (
			bracket?.type !== "single_elimination" &&
			bracket?.type !== "double_elimination"
		) {
			continue;
		}

		const args = {
			type: bracket.type,
			data: bracket.data,
			groupId: BracketFocus.resolveGroupId({
				data: bracket.data,
				featuredMatchId,
			}),
		};
		result[idx] = {
			winners: BracketFocus.sideRoundNames({ ...args, side: "winners" }),
			losers:
				bracket.type === "double_elimination"
					? BracketFocus.sideRoundNames({ ...args, side: "losers" })
					: [],
		};
	}

	return result;
}

function featuredMatchJoinInfo({
	tournament,
	match,
}: {
	tournament: Tournament;
	match: NonNullable<
		Awaited<ReturnType<typeof TournamentMatchRepository.findMatchById>>
	>;
}) {
	if (match.winnerSide) return null;

	const teamOne = match.opponentOne?.id
		? tournament.teamById(match.opponentOne.id)
		: null;
	const teamTwo = match.opponentTwo?.id
		? tournament.teamById(match.opponentTwo.id)
		: null;
	if (!teamOne || !teamTwo) return null;

	const bracketIdx = tournament.matchIdToBracketIdx(match.id);
	const bracket =
		typeof bracketIdx === "number" ? tournament.bracketByIdx(bracketIdx) : null;

	return resolveJoinInfo({
		tournament,
		teams: [teamOne, teamTwo],
		bracketContext: {
			bracketIdx,
			bracketType: bracket?.type ?? null,
			groupNumber:
				bracket?.data.group.find((group) => group.id === match.groupId)
					?.number ?? null,
			hasRoundRobin: tournament.bracketsMeta.some(
				(meta) => meta.type === "round_robin",
			),
		},
	});
}
