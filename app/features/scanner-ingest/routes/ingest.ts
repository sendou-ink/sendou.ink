import * as R from "remeda";
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import { lobbyChannel } from "~/features/lobbies/lobbies-utils";
import type { ScannerMatch } from "~/features/scanner/core/scanner-match";
import {
	isLinkableLobby,
	isUploadedLobby,
} from "~/features/scanner/scanner-types";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { logger } from "~/utils/logger";
import * as Matches from "../core/Matches";
import * as Scoreboards from "../core/Scoreboards";
import * as ScannerIngestRepository from "../ScannerIngestRepository.server";
import {
	type IngestedMatchLink,
	type IngestResponse,
	ingestBodySchema,
} from "../scanner-ingest-schemas";

/** How far back the POV user's reported games are content-resolution candidates */
const CONTENT_RESOLUTION_WINDOW_DAYS = 365;

/** Real senders store a few dozen matches an hour at most. */
const MAX_STORED_MATCHES_PER_HOUR = 200;
/** Real senders store a couple hundred kilobytes a day at most (timelines compressed). */
const MAX_STORED_BYTES_PER_DAY = 2 * 1024 * 1024;

/** Stored matches created this close to a sent read's detection time are from the same capture. */
const SAME_CAPTURE_WINDOW_SECONDS = 3 * 60 * 60;

export const POST = defineHandler(
	{ body: ingestBodySchema },
	async ({ body }) => {
		const user = requireUser();

		const povUserId = user.id;

		const requestMatches = body.matches.map(withoutDisprovenCast);
		const indexedMatches = requestMatches
			.map((match, requestIndex) => ({ match, requestIndex }))
			.filter(({ match }) => isLinkableLobby(match.lobby));
		const matches = indexedMatches.map(({ match }) => match);
		const storeOnlyMatches = requestMatches.filter(
			(match) => isUploadedLobby(match.lobby) && !isLinkableLobby(match.lobby),
		);
		if (matches.length === 0 && storeOnlyMatches.length === 0) {
			return {
				storedMatchesCount: 0,
				mergedMatchesCount: 0,
				linkedGamesCount: 0,
				linkedMatches: [],
				contextResolved: false,
			} satisfies IngestResponse;
		}

		await requireIngestQuota(povUserId);

		const storedOnly = await ScannerIngestRepository.addOrMergeMatches({
			povUserId,
			submitterUserId: user.id,
			matches: storeOnlyMatches,
			context: null,
		});

		const clockOffset = await consoleClockOffsetOf({ matches, povUserId });
		const alignedMatches = matches.map((match) =>
			Scoreboards.withConsoleClockOffset(match, clockOffset),
		);

		const resolved =
			matches.length > 0
				? await resolveIngestContext({
						matches: alignedMatches,
						povUserId,
						casterUserId: user.id,
					})
				: null;

		const linkable = await ScannerIngestRepository.addOrMergeMatches({
			povUserId,
			submitterUserId: user.id,
			matches,
			context: resolved?.context ?? null,
		});
		const { effectiveMatches } = linkable;
		const insertedCount = storedOnly.insertedCount + linkable.insertedCount;
		const mergedCount = storedOnly.mergedCount + linkable.mergedCount;

		let linkedGamesCount = 0;
		let linkedMatches: IngestResponse["linkedMatches"] = [];
		if (resolved) {
			const matched = Scoreboards.matchedGames({
				matches: effectiveMatches.map((effective) =>
					Scoreboards.withConsoleClockOffset(effective.data, clockOffset),
				),
				games: resolved.games,
				povUserId,
			});

			linkedGamesCount = await ScannerIngestRepository.addLinks({
				links: matched.map(({ matchIndex, game }) => ({
					ingestedMatchId: effectiveMatches[matchIndex]!.id,
					match: effectiveMatches[matchIndex]!.data,
					game,
				})),
				povUserId,
			});

			linkedMatches = matched.map(({ matchIndex, game }) => ({
				matchIndex: indexedMatches[matchIndex]!.requestIndex,
				link: ingestedMatchLink(resolved.context, game.target),
			}));

			await revalidateLinkedPages(matched.map(({ game }) => game.target));

			logger.debug(
				`ingest: ${Scoreboards.contextKey(resolved.context)} matched ${matched.length} games, ` +
					`${linkedGamesCount} newly linked (stored ${insertedCount}, merged ${mergedCount})`,
			);
		} else {
			logger.debug(
				`ingest: stored ${insertedCount} matches (${mergedCount} merged) without a resolved context ` +
					`(povUserId=${povUserId})`,
			);
		}

		return {
			storedMatchesCount: insertedCount,
			mergedMatchesCount: mergedCount,
			linkedGamesCount,
			linkedMatches,
			contextResolved: resolved !== null,
		} satisfies IngestResponse;
	},
);

/** Match and lobby pages show linked scoreboards, so their viewers refetch, the sender's own tabs included. */
async function revalidateLinkedPages(
	targets: Scoreboards.IngestableGameTarget[],
) {
	const channels = new Set<string>();
	for (const target of targets) {
		if (target.type === "tournament") {
			channels.add(tournamentMatchChannel(target.tournamentMatchId));
		} else if (target.type === "lobby") {
			channels.add(lobbyChannel(target.lobbyId));
		}
	}

	const groupMatchIds = R.unique(
		targets.flatMap((target) =>
			target.type === "sendouq" ? [target.groupMatchId] : [],
		),
	);
	for (const groupMatchId of groupMatchIds) {
		const chatRoomId = await SQMatchRepository.findChatRoomIdById(groupMatchId);
		if (chatRoomId !== null) channels.add(chatRoomChannel(chatRoomId));
	}

	ChatSystemMessage.send(
		Array.from(channels, (channel) => ({ channel, authorUserId: null })),
	);
}

async function requireIngestQuota(povUserId: number) {
	const now = Temporal.Now.instant();
	const usage = await ScannerIngestRepository.findIngestQuotaUsage({
		povUserId,
		hourStart: now.subtract({ hours: 1 }),
		dayStart: now.subtract({ hours: 24 }),
	});

	if (
		usage.matchesInHour >= MAX_STORED_MATCHES_PER_HOUR ||
		usage.bytesInDay >= MAX_STORED_BYTES_PER_DAY
	) {
		throw new Response("Upload limit reached, try again later", {
			status: 429,
		});
	}
}

function ingestedMatchLink(
	context: Scoreboards.IngestContext,
	target: Scoreboards.IngestableGameTarget,
): IngestedMatchLink {
	if (target.type === "tournament" && context.type === "tournament") {
		return {
			type: "tournament",
			tournamentId: context.tournamentId,
			matchId: target.tournamentMatchId,
		};
	}
	if (target.type === "sendouq") {
		return { type: "sendouq", groupMatchId: target.groupMatchId };
	}
	if (target.type === "lobby") {
		return { type: "lobby", lobbyId: target.lobbyId };
	}
	throw new Error("ingest link target does not match its resolved context");
}

interface ResolvedIngestContext {
	context: Scoreboards.IngestContext;
	games: Scoreboards.IngestableGameWithContext[];
}

interface IngestContextCandidate {
	context: Scoreboards.IngestContext;
	loadGames: () => Promise<Scoreboards.IngestableGameWithContext[]>;
}

/**
 * Resolves the context (tournament or SendouQ match) a request's matches belong to. The user's
 * activity around play time is the strong signal: their match running when the game started and
 * when its results showed (for cast footage, the casted sets of tournaments they help run).
 * Candidates are scored by how many matches would link, but kept even when nothing links yet (a
 * live minimap-only match still gets its hint).
 * Without activity (a set that outlasted the activity window) the user's history decides: the
 * context whose games were reported around the matches' play times.
 */
async function resolveIngestContext({
	matches,
	povUserId,
	casterUserId,
}: {
	matches: ScannerMatch[];
	povUserId: number | null;
	casterUserId: number | null;
}): Promise<ResolvedIngestContext | null> {
	const anchors = activityAnchors(matches);
	const at = anchors[0]!;
	const hasPovMatches = matches.some((match) => !match.cast);
	const hasCastMatches = matches.some((match) => match.cast);

	const candidates: IngestContextCandidate[] = [];
	const seenContexts = new Set<string>();
	const addCandidate = (candidate: IngestContextCandidate) => {
		const key = Scoreboards.contextKey(candidate.context);
		if (seenContexts.has(key)) return;
		seenContexts.add(key);
		candidates.push(candidate);
	};

	if (povUserId && hasPovMatches) {
		for (const anchor of anchors) {
			const groupMatchId = await ScannerIngestRepository.groupMatchIdAt({
				userId: povUserId,
				at: anchor,
			});
			if (groupMatchId) {
				addCandidate({
					context: { type: "sendouq", groupMatchId },
					loadGames: () =>
						ScannerIngestRepository.gamesInGroupMatch(groupMatchId),
				});
			}
		}

		for (const anchor of anchors) {
			const lobbySetId = await ScannerIngestRepository.lobbySetIdAt({
				userId: povUserId,
				at: anchor,
			});
			if (lobbySetId) {
				addCandidate({
					context: { type: "lobby", lobbySetId },
					loadGames: () => ScannerIngestRepository.gamesInLobbySet(lobbySetId),
				});
			}
		}

		const tournamentMatchIdsByTournamentId = new Map<number, number[]>();
		for (const anchor of anchors) {
			const activity = await ScannerIngestRepository.tournamentActivityAt({
				userId: povUserId,
				at: anchor,
			});
			if (!activity) continue;

			const matchIds =
				tournamentMatchIdsByTournamentId.get(activity.tournamentId) ?? [];
			if (!matchIds.includes(activity.tournamentMatchId)) {
				matchIds.push(activity.tournamentMatchId);
			}
			tournamentMatchIdsByTournamentId.set(activity.tournamentId, matchIds);
		}
		for (const [
			tournamentId,
			tournamentMatchIds,
		] of tournamentMatchIdsByTournamentId) {
			addCandidate({
				context: { type: "tournament", tournamentId },
				loadGames: () =>
					// a live send carries a single match, so the mode+stage order
					// that anchors a whole scan is absent and the walk would take
					// the first free game on that map anywhere in the tournament —
					// some earlier round's. Only the set being played can be meant.
					matches.length === 1
						? ScannerIngestRepository.gamesInTournamentMatches(
								tournamentMatchIds,
							)
						: ScannerIngestRepository.gamesPlayedByUserInTournament({
								userId: povUserId,
								tournamentId,
							}),
			});
		}
	}

	if (casterUserId && hasCastMatches) {
		const staffTournamentIds =
			await ScannerIngestRepository.staffTournamentIdsAt({
				userId: casterUserId,
				at,
			});
		for (const tournamentId of staffTournamentIds) {
			addCandidate({
				context: { type: "tournament", tournamentId },
				loadGames: () =>
					ScannerIngestRepository.castedGamesInTournament(tournamentId),
			});
		}
	}

	let best: {
		candidate: IngestContextCandidate;
		games: Scoreboards.IngestableGameWithContext[];
		matched: number;
	} | null = null;
	for (const candidate of candidates) {
		const games = await candidate.loadGames();
		const matched = Scoreboards.matchedGames({
			matches,
			games,
			povUserId,
		}).length;
		if (!best || matched > best.matched) {
			best = { candidate, games, matched };
		}
	}
	if (best) {
		logger.debug(
			`ingest: resolved ${Scoreboards.contextKey(best.candidate.context)} for user ${povUserId} ` +
				`from activity at ${Temporal.Instant.fromEpochMilliseconds(at)} (${best.matched} matches aligned, ${candidates.length} candidates)`,
		);
		return {
			context: best.candidate.context,
			games: best.games,
		};
	}

	if (povUserId && hasPovMatches && countAttachableMatches(matches) >= 2) {
		const since = Temporal.Now.instant().subtract({
			hours: 24 * CONTENT_RESOLUTION_WINDOW_DAYS,
		});
		const games = [
			...(await ScannerIngestRepository.gamesPlayedByUserSince({
				userId: povUserId,
				since,
			})),
			...(await ScannerIngestRepository.sendouqGamesPlayedByUserSince({
				userId: povUserId,
				since,
			})),
			...(await ScannerIngestRepository.lobbyGamesPlayedByUserSince({
				userId: povUserId,
				since,
			})),
		];
		const context = Scoreboards.resolveContext({ matches, games, povUserId });
		if (context) {
			const key = Scoreboards.contextKey(context);
			logger.debug(
				`ingest: resolved ${key} for user ${povUserId} from match contents ` +
					`(${games.length} candidate games)`,
			);
			return {
				context,
				games: games.filter(
					(game) => Scoreboards.contextKey(game.context) === key,
				),
			};
		}
	}

	logger.debug(
		`ingest: no context for user ${povUserId} at ${Temporal.Instant.fromEpochMilliseconds(at)}`,
	);
	return null;
}

/**
 * The sender's console clock offset (`Scoreboards.consoleClockOffset`), 0 unless the request holds
 * battle log screens browsed later. A live capture sends each browsed replay on its own, so the
 * capture's earlier stored reads count too: alone, one read can't tell an offset from another play
 * of the same map.
 */
async function consoleClockOffsetOf({
	matches,
	povUserId,
}: {
	matches: ScannerMatch[];
	povUserId: number;
}): Promise<number> {
	const consoleReads = matches.filter(Scoreboards.isConsoleClockRead);
	if (consoleReads.length === 0) return 0;

	const shownAts = consoleReads.map((match) => match.startsAt!);
	const capturedMatches =
		await ScannerIngestRepository.findMatchesCreatedBetween({
			povUserId,
			createdFrom: Temporal.Instant.fromEpochMilliseconds(
				(Math.min(...shownAts) - SAME_CAPTURE_WINDOW_SECONDS) * 1000,
			),
			createdTo: Temporal.Instant.fromEpochMilliseconds(
				(Math.max(...shownAts) + SAME_CAPTURE_WINDOW_SECONDS) * 1000,
			),
		});
	const candidates = [
		...consoleReads,
		...capturedMatches.filter(Scoreboards.isConsoleClockRead),
	];

	const since = Temporal.Instant.fromEpochMilliseconds(
		Math.min(...candidates.map((match) => match.playedAt!)) -
			Scoreboards.MAX_CONSOLE_CLOCK_OFFSET_MS,
	);
	const games = [
		...(await ScannerIngestRepository.gamesPlayedByUserSince({
			userId: povUserId,
			since,
		})),
		...(await ScannerIngestRepository.sendouqGamesPlayedByUserSince({
			userId: povUserId,
			since,
		})),
		...(await ScannerIngestRepository.lobbyGamesPlayedByUserSince({
			userId: povUserId,
			since,
		})),
	];

	const offset = Scoreboards.consoleClockOffset({
		matches: candidates,
		games,
		povUserId,
	});
	if (offset !== 0) {
		logger.debug(
			`ingest: console clock of user ${povUserId} runs ${Math.round(offset / 60_000)} min off ` +
				`(${consoleReads.length} reads sent, ${capturedMatches.length} stored from the capture)`,
		);
	}
	return offset;
}

/** Matches that could link to a reported game: their winner is known. */
function countAttachableMatches(matches: ScannerMatch[]): number {
	return matches.filter((match) => match.winner !== null).length;
}

/** A results-screen POV seat disproves the cast flag (casts never see one), so a misflagged read still resolves through the sender's activity. */
function withoutDisprovenCast(match: ScannerMatch): ScannerMatch {
	if (!match.cast || match.pov === null) return match;

	return { ...match, cast: false };
}

/**
 * Wall-clock ms to look the user's activity up at: the latest game's results screen, then its
 * start, else "now" (live reads without a scoreboard). A set's last game is reported before its
 * results screen shows and the report starts the team's next set, so only the game's start still
 * falls inside the set it belongs to. Newest first, as a tie goes to the first candidate.
 */
function activityAnchors(matches: ScannerMatch[]): number[] {
	const latest = R.firstBy(
		matches.filter((match) => match.playedAt !== null),
		[(match) => match.playedAt!, "desc"],
	);
	if (!latest) return [Temporal.Now.instant().epochMilliseconds];

	const startedAt = Matches.gameStartedAt(latest);
	return startedAt === null
		? [latest.playedAt!]
		: [latest.playedAt!, startedAt];
}
