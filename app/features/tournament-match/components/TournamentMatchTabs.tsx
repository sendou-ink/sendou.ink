import { revalidate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo, Show } from "solid-js";
import {
	resolveTimelineScoreboard,
	resolveTimelineWeapons,
} from "~/components/match-page/ingested-scoreboard";
import { MatchNotesTab } from "~/components/match-page/MatchNotesTab";
import { MatchResultTab } from "~/components/match-page/MatchResultTab";
import { MatchRosterTab } from "~/components/match-page/MatchRosterTab";
import { MatchTabs, TAB_KEYS } from "~/components/match-page/MatchTabs";
import type {
	TimelineMap,
	TimelinePickBanEvent,
} from "~/components/match-page/MatchTimeline";
import type { WeaponPoolWeapon } from "~/components/match-page/WeaponPool";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentTeamToActiveRosterUserIds } from "~/features/tournament-bracket/tournament-bracket-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToJavascriptTimestamp } from "~/utils/dates";
import { tournamentTeamPage } from "~/utils/urls";
import * as queries from "../api/tournament-match-queries";
import {
	type MatchPageTeam,
	type TournamentMatchData,
	useMatch,
} from "../match-page-context";
import { TournamentMatchActionPickBanTab } from "./TournamentMatchActionPickBanTab";
import { TournamentMatchActionTab } from "./TournamentMatchActionTab";
import { TournamentMatchAdminTab } from "./TournamentMatchAdminTab";
import { TournamentMatchScheduleTab } from "./TournamentMatchScheduleTab";
import { RequestToButton } from "./TournamentMatchToRequest";

type MatchTabKey = (typeof TAB_KEYS)[keyof typeof TAB_KEYS];

export function TournamentMatchTabs(props: { data: TournamentMatchData }) {
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	const alertTabs = () =>
		props.data.toRequest && tournament().isOrganizer(user())
			? [TAB_KEYS.ADMIN]
			: undefined;

	const bothTeams = (): [MatchPageTeam, MatchPageTeam] | null => {
		const [teamOne, teamTwo] = match.teams();

		return teamOne && teamTwo ? [teamOne, teamTwo] : null;
	};

	return (
		<Show
			when={bothTeams()}
			fallback={
				// waiting on team(s): only a subset of tabs can be rendered
				match.tabs().length > 0 ? (
					<MatchTabs tabs={match.tabs()} alertTabs={alertTabs()}>
						{match.tabs().includes(TAB_KEYS.ROSTERS) ? (
							<TournamentMatchRosterTab data={props.data} />
						) : null}
						{match.tabs().includes(TAB_KEYS.ADMIN) ? (
							<TournamentMatchAdminTab data={props.data} />
						) : null}
					</MatchTabs>
				) : null
			}
		>
			{(teams) => (
				<BothTeamsTabs
					data={props.data}
					teams={teams()}
					alertTabs={alertTabs()}
				/>
			)}
		</Show>
	);
}

function BothTeamsTabs(props: {
	data: TournamentMatchData;
	teams: [MatchPageTeam, MatchPageTeam];
	alertTabs: MatchTabKey[] | undefined;
}) {
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	const opponentOneId = () => props.teams[0].id;
	const opponentTwoId = () => props.teams[1].id;

	const requestToTab = () =>
		resolveRequestToTab({
			tabs: match.tabs(),
			matchIsOver: props.data.matchIsOver,
		});

	const userTeamId = () => {
		const userTournamentTeamId = tournament().teamMemberOfByUser(user())?.id;

		return userTournamentTeamId === opponentOneId() ||
			userTournamentTeamId === opponentTwoId()
			? (userTournamentTeamId ?? null)
			: null;
	};

	const pickBanData = createMemo(
		() => resolveTimelinePickBanData(props.data, opponentOneId(), props.teams),
		{ lazy: true },
	);
	const timelineMaps = createMemo(
		() => {
			const pickedBySlot = pickBanData()?.pickedBySlot;

			return resolveTimelineMaps(
				props.data,
				opponentOneId(),
				opponentTwoId(),
			).map((m, i) => ({ ...m, pickedBy: pickedBySlot?.get(i) }));
		},
		{ lazy: true },
	);

	const pickBanStep = () => {
		const turnOfResult = match.turnOfResult();

		return match.isPickBanStep() && turnOfResult ? turnOfResult : null;
	};

	return (
		<MatchTabs
			tabs={match.tabs()}
			alertTabs={props.alertTabs}
			defaultTab={
				props.data.schedule.phase === "UNSCHEDULED"
					? TAB_KEYS.SCHEDULE
					: undefined
			}
		>
			<TournamentMatchRosterTab data={props.data}>
				{requestToTab() === TAB_KEYS.ROSTERS ? (
					<div class="stack items-center mt-4">
						<RequestToButton data={props.data} />
					</div>
				) : null}
			</TournamentMatchRosterTab>
			{match.tabs().includes(TAB_KEYS.SCHEDULE) ? (
				<TournamentMatchScheduleTab data={props.data} />
			) : null}
			{match.tabs().includes(TAB_KEYS.ACTION) ? (
				<Show
					when={pickBanStep()}
					fallback={
						<TournamentMatchActionTab
							data={props.data}
							ownTeamId={userTeamId()}
						/>
					}
				>
					{(turnOfResult) => (
						<Show
							when={`${turnOfResult().teamId}-${props.data.pickBanEventCount}`}
							keyed
						>
							{(_turnKey) => (
								<TournamentMatchActionPickBanTab
									data={props.data}
									teams={props.teams}
									turnOfResult={turnOfResult()}
								/>
							)}
						</Show>
					)}
				</Show>
			) : null}
			{match.tabs().includes(TAB_KEYS.NOTES) ? (
				<Show when={match.currentMap()}>
					{(currentMap) => (
						<MatchNotesTab
							stageId={currentMap().stageId}
							// the tab is only shown while the stage has notes
							onDeleted={() =>
								void revalidate(queries.tournamentMatchDetails.key)
							}
						/>
					)}
				</Show>
			) : null}
			{match.tabs().includes(TAB_KEYS.ADMIN) ? (
				<TournamentMatchAdminTab data={props.data} />
			) : null}
			{match.tabs().includes(TAB_KEYS.RESULT) ? (
				<MatchResultTab
					teams={resolveTimelineTeams(
						opponentOneId(),
						opponentTwoId(),
						tournament(),
					)}
					score={{
						alpha: match.scores()[0],
						bravo: match.scores()[1],
					}}
					maps={timelineMaps()}
					pickBanRowsBySlot={pickBanData()?.rowsBySlot}
					isOngoing={!props.data.matchIsOver && props.data.results.length > 0}
				>
					{requestToTab() === TAB_KEYS.RESULT ? (
						<div class="stack items-center mt-4">
							<RequestToButton data={props.data} />
						</div>
					) : null}
				</MatchResultTab>
			) : null}
		</MatchTabs>
	);
}

/** The Action tab of an ongoing match and the Result tab of a finished one hold "Request TO", the always shown Rosters tab otherwise. */
function resolveRequestToTab({
	tabs,
	matchIsOver,
}: {
	tabs: MatchTabKey[];
	matchIsOver: boolean;
}): MatchTabKey {
	if (!matchIsOver && tabs.includes(TAB_KEYS.ACTION)) return TAB_KEYS.ACTION;
	if (matchIsOver && tabs.includes(TAB_KEYS.RESULT)) return TAB_KEYS.RESULT;
	return TAB_KEYS.ROSTERS;
}

function resolveTimelineTeams(
	opponentOneId: number,
	opponentTwoId: number,
	tournament: Tournament,
) {
	const teamOne = tournament.teamById(opponentOneId);
	const teamTwo = tournament.teamById(opponentTwoId);

	return {
		alpha: {
			name: teamOne?.name ?? "?",
			avatar: teamOne ? (teamOne.logoUrl ?? undefined) : undefined,
		},
		bravo: {
			name: teamTwo?.name ?? "?",
			avatar: teamTwo ? (teamTwo.logoUrl ?? undefined) : undefined,
		},
	};
}

function resolveTimelineMaps(
	data: TournamentMatchData,
	opponentOneId: number,
	opponentTwoId: number,
): TimelineMap[] {
	const playerById = new Map(data.match.players.map((p) => [p.id, p]));

	const resolveRoster = (
		participants: (typeof data.results)[number]["participants"],
		tournamentTeamId: number,
	) =>
		participants
			.filter((p) => p.tournamentTeamId === tournamentTeamId)
			.map((p) => playerById.get(p.userId))
			.filter((u): u is NonNullable<typeof u> => u !== undefined)
			.map((u) => ({
				id: u.id,
				username: u.username,
				customUrl: u.customUrl,
				avatar: u.avatar,
			}));

	return data.results.map((result, mapIndex) => {
		const alphaRoster = resolveRoster(result.participants, opponentOneId);
		const bravoRoster = resolveRoster(result.participants, opponentTwoId);

		const ingestedScoreboard = data.ingestedScoreboards.find(
			(scoreboard) => scoreboard.mapIndex === mapIndex,
		);
		const alphaIsWinner = result.winnerTeamId === opponentOneId;

		const weaponFor = (userId: number) =>
			data.reportedWeapons?.find(
				(w) => w.mapIndex === mapIndex && w.userId === userId,
			)?.weaponSplId ?? null;

		const weaponsFor = (
			roster: ReturnType<typeof resolveRoster>,
			tournamentTeamId: number,
		): WeaponPoolWeapon[] =>
			resolveTimelineWeapons({
				linkedWeapons: roster.map((u) => weaponFor(u.id)),
				ingestedPlayers: ingestedScoreboard?.data.players ?? [],
				tournamentTeamId,
			});

		const alphaWeapons = weaponsFor(alphaRoster, opponentOneId);
		const bravoWeapons = weaponsFor(bravoRoster, opponentTwoId);
		const hasAnyWeapon =
			alphaWeapons.some((w) => w !== null) ||
			bravoWeapons.some((w) => w !== null);

		return {
			stageId: result.stageId,
			mode: result.mode,
			timestamp: databaseTimestampToJavascriptTimestamp(result.createdAt),
			winner: alphaIsWinner ? ("ALPHA" as const) : ("BRAVO" as const),
			rosters: {
				alpha: alphaRoster,
				bravo: bravoRoster,
			},
			weapons: hasAnyWeapon
				? { alpha: alphaWeapons, bravo: bravoWeapons }
				: undefined,
			ko: result.ko !== null ? Boolean(result.ko) : undefined,
			scoreboard: resolveTimelineScoreboard(
				ingestedScoreboard?.data,
				alphaIsWinner,
				() => loadTimelines(data.match, mapIndex),
			),
		};
	});
}

async function loadTimelines(
	match: TournamentMatchData["match"],
	mapIndex: number,
) {
	const timelines = await queries.tournamentScannedTimelines(
		String(match.tournamentId),
		String(match.id),
	);

	return timelines.find((map) => map.mapIndex === mapIndex) ?? {};
}

function resolveTimelinePickBanData(
	data: TournamentMatchData,
	opponentOneId: number,
	pickBanTeams:
		| [ReturnType<Tournament["teamById"]>, ReturnType<Tournament["teamById"]>]
		| undefined,
):
	| {
			rowsBySlot: TimelinePickBanEvent[][];
			pickedBySlot: Map<number, "ALPHA" | "BRAVO">;
	  }
	| undefined {
	const maps = data.match.roundMaps;
	if (!maps?.pickBan || !pickBanTeams?.[0] || !pickBanTeams[1]) {
		return undefined;
	}

	const pickBanTeamsLite: [PickBan.PickBanTeam, PickBan.PickBanTeam] = [
		{ id: pickBanTeams[0].id, seed: pickBanTeams[0].seed ?? 0 },
		{ id: pickBanTeams[1].id, seed: pickBanTeams[1].seed ?? 0 },
	];

	const rowsBySlot: TimelinePickBanEvent[][] = Array.from(
		{ length: data.results.length + 1 },
		() => [],
	);
	const pickedBySlot = new Map<number, "ALPHA" | "BRAVO">();

	for (let i = 0; i < data.pickBanEvents.length; i++) {
		const event = data.pickBanEvents[i]!;
		if (event.type === "ROLL") continue;

		const teamId = PickBan.teamOfEvent({
			eventIndex: i,
			maps,
			teams: pickBanTeamsLite,
			results: data.results,
			matchId: data.match.id,
		});
		if (teamId === null) continue;

		const slot = slotOfEvent({ eventIndex: i, maps });
		const side: "ALPHA" | "BRAVO" =
			teamId === opponentOneId ? "ALPHA" : "BRAVO";

		const isMapPick = event.type === "PICK" && event.stageId !== null;
		if (isMapPick && slot < data.results.length) {
			pickedBySlot.set(slot, side);
			continue;
		}

		const isPick = event.type === "PICK" || event.type === "MODE_PICK";
		const kind: "PICK" | "BAN" = isPick ? "PICK" : "BAN";
		const bucketIndex = Math.min(slot, rowsBySlot.length - 1);
		const bucket = rowsBySlot[bucketIndex]!;
		const last = bucket[bucket.length - 1];
		const entry = {
			stageId: event.stageId ?? undefined,
			mode: event.mode ?? undefined,
		};

		if (last && last.kind === kind) {
			(side === "ALPHA" ? last.alphaEntries : last.bravoEntries).push(entry);
		} else {
			bucket.push({
				kind,
				alphaEntries: side === "ALPHA" ? [entry] : [],
				bravoEntries: side === "BRAVO" ? [entry] : [],
			});
		}
	}

	return { rowsBySlot, pickedBySlot };
}

function slotOfEvent({
	eventIndex,
	maps,
}: {
	eventIndex: number;
	maps: NonNullable<TournamentMatchData["match"]["roundMaps"]>;
}): number {
	switch (maps.pickBan) {
		case "BAN_2":
			return 0;
		case "COUNTERPICK":
		case "COUNTERPICK_MODE_REPEAT_OK":
			return eventIndex + 1;
		case "CUSTOM": {
			const customFlow = maps.customFlow;
			if (!customFlow) return 0;
			const preSetLength = customFlow.preSet.length;
			const postGameLength = customFlow.postGame.length;
			if (eventIndex < preSetLength) return 0;
			if (postGameLength === 0) return 0;
			return (
				PickBan.postGameCycleIndex({
					eventIndex,
					preSetLength,
					postGameLength,
				}) + 1
			);
		}
		default:
			return 0;
	}
}

function TournamentMatchRosterTab(props: {
	data: TournamentMatchData;
	children?: JSX.Element;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	function rosterTeamData(team: MatchPageTeam) {
		const subbedOut =
			!props.data.matchIsOver &&
			team.activeRosterUserIds &&
			team.memberUserIds.length > tournament().minMembersPerTeam
				? team.memberUserIds.filter(
						(userId) => !team.activeRosterUserIds!.includes(userId),
					)
				: undefined;

		return {
			team: {
				id: team.id,
				name: team.name,
				url: tournamentTeamPage({
					tournamentId: tournament().ctx.id,
					tournamentTeamId: team.id,
				}),
				avatar: team.logoUrl ?? undefined,
			},
			members: team.members.map((m) => ({
				id: m.userId,
				username: m.username,
				customUrl: m.customUrl,
				avatar: m.avatar,
				inGameName: m.inGameName,
			})),
			subbedOut,
			seed: team.seed,
		};
	}

	function canEditSubbedOutForTeam(team: MatchPageTeam) {
		if (props.data.matchIsOver) return false;
		if (team.memberUserIds.length <= tournament().minMembersPerTeam) {
			return false;
		}

		const currentUser = user();
		const isMemberOfTeam = currentUser
			? team.memberUserIds.includes(currentUser.id)
			: false;
		return isMemberOfTeam || tournament().canReportAnyScore(currentUser);
	}

	function needsActiveRosterSelection(team: MatchPageTeam) {
		if (!canEditSubbedOutForTeam(team)) return false;
		return !tournamentTeamToActiveRosterUserIds(
			team,
			tournament().minMembersPerTeam,
		);
	}

	function handleSubbedOutChange(teamId: number, subbedOut: number[]) {
		const team = match.teams().find((candidate) => candidate?.id === teamId);
		if (!team) return;

		const activeRoster = team.memberUserIds.filter(
			(userId) => !subbedOut.includes(userId),
		);

		void match.mutations.setActiveRoster({
			...match.ref(),
			roster: activeRoster,
			teamId,
		});
	}

	const tbdTeam = () => ({
		defaultName: t("tournament:match.tbd"),
		members: [],
	});

	return (
		<MatchRosterTab
			minMembersPerTeam={tournament().minMembersPerTeam}
			canEditSubbedOut={[
				match.teams()[0] ? canEditSubbedOutForTeam(match.teams()[0]!) : false,
				match.teams()[1] ? canEditSubbedOutForTeam(match.teams()[1]!) : false,
			]}
			defaultIsEditing={[
				match.teams()[0]
					? needsActiveRosterSelection(match.teams()[0]!)
					: false,
				match.teams()[1]
					? needsActiveRosterSelection(match.teams()[1]!)
					: false,
			]}
			onSubbedOutChange={handleSubbedOutChange}
			isSubmitting={match.mutations.setActiveRoster.pending()}
			teams={[
				match.teams()[0] ? rosterTeamData(match.teams()[0]!) : tbdTeam(),
				match.teams()[1] ? rosterTeamData(match.teams()[1]!) : tbdTeam(),
			]}
		>
			{props.children}
		</MatchRosterTab>
	);
}
