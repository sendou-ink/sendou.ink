import { type Accessor, Match, Show, Switch } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { CalendarClock, Undo2 } from "~/components/icons/lucide";
import { MatchActionTab } from "~/components/match-page/MatchActionTab";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { matchPageSearchParams } from "~/components/match-page/match-page-search-params";
import { useMatchWeaponReport } from "~/components/match-page/useMatchWeaponReport";
import {
	WeaponReporter,
	type WeaponReporterProps,
} from "~/components/match-page/WeaponReporter";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { isSetOverByScore } from "~/features/tournament-bracket/core/engine";
import { tournamentTeamToActiveRosterUserIds } from "~/features/tournament-bracket/tournament-bracket-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { databaseTimestampToJavascriptTimestamp } from "~/utils/dates";
import type { CommonUser } from "~/utils/kysely.server";
import * as mutations from "../api/tournament-match-mutations";
import {
	type MatchPageTeam,
	type TournamentMatchData,
	useMatch,
} from "../match-page-context";
import { RequestToButton } from "./TournamentMatchToRequest";

export function TournamentMatchActionTab(props: {
	data: TournamentMatchData;
	ownTeamId: number | null;
}) {
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	const weaponReport = useTournamentWeaponReport({
		data: () => props.data,
		viewerUserId: () => user()?.id,
		weaponReportingOpen: () => tournament().weaponReportingOpen,
	});

	const bothTeams = (): [MatchPageTeam, MatchPageTeam] | null => {
		const [teamOne, teamTwo] = match.teams();

		return teamOne && teamTwo ? [teamOne, teamTwo] : null;
	};

	const reportable = () => {
		const currentMap = match.currentMap();
		const teams = bothTeams();

		return currentMap && teams ? { currentMap, teams } : null;
	};

	// no current map to report during pick/ban, but a previous game's score can still be undone (not once the set is over)
	const canUndo = () => match.scoreSum() > 0 && !props.data.matchIsOver;

	const setEnding = () => {
		const teams = bothTeams();
		if (!teams) return undefined;
		const [teamOne, teamTwo] = teams;
		const scores = match.scores();

		const count = props.data.match.roundMaps.count;
		const countType = props.data.match.roundMaps.type;

		const setEndingTeamIds: number[] = [];
		if (
			isSetOverByScore({
				scores: [scores[0] + 1, scores[1]],
				count,
				countType,
			})
		) {
			setEndingTeamIds.push(teamOne.id);
		}
		if (
			isSetOverByScore({
				scores: [scores[0], scores[1] + 1],
				count,
				countType,
			})
		) {
			setEndingTeamIds.push(teamTwo.id);
		}

		return setEndingTeamIds.length > 0
			? {
					...buildSetEndingData({
						teams: [teamOne, teamTwo],
						scores,
						results: props.data.results,
						opponentOneId: teamOne.id,
					}),
					setEndingTeamIds,
				}
			: undefined;
	};

	return (
		<Switch>
			<Match when={!match.currentMap()}>
				<SendouTabPanel id={TAB_KEYS.ACTION}>
					{canUndo() ? <UndoReportButton scoreSum={match.scoreSum()} /> : null}
					{props.data.matchIsOver ? null : (
						<div class="stack items-center">
							<RequestToButton data={props.data} />
						</div>
					)}
					<Show when={weaponReport()}>
						{(report) => (
							<WeaponReporter {...report()} standalone={!canUndo()} />
						)}
					</Show>
				</SendouTabPanel>
			</Match>
			<Match when={reportable()}>
				{(ready) => (
					<Show when={String(match.scoreSum())} keyed>
						{(_scoreKey) => (
							<MatchActionTab
								teams={[
									{
										id: ready().teams[0].id,
										name: ready().teams[0].name,
										avatar: ready().teams[0].logoUrl ?? undefined,
									},
									{
										id: ready().teams[1].id,
										name: ready().teams[1].name,
										avatar: ready().teams[1].logoUrl ?? undefined,
									},
								]}
								ownTeamId={props.ownTeamId}
								stageId={ready().currentMap.stageId}
								mode={ready().currentMap.mode}
								withKo={props.data.bracketContext.collectsKos}
								setEnding={setEnding()}
								isSubmitting={match.mutations.reportScore.pending()}
								onSubmit={({ winnerId, ko }) => {
									void match.mutations.reportScore({
										...match.ref(),
										winnerTeamId: winnerId,
										position: match.scoreSum(),
										...(typeof ko === "boolean" ? { ko } : {}),
									});
								}}
								actionButtons={
									<>
										<UndoReportButton scoreSum={match.scoreSum()} />
										{props.data.schedule.canSeeBoard ? (
											<RescheduleButton />
										) : null}
										<RequestToButton data={props.data} />
									</>
								}
								secondaryAction={
									<Show when={weaponReport()}>
										{(report) => <WeaponReporter {...report()} />}
									</Show>
								}
							/>
						)}
					</Show>
				)}
			</Match>
		</Switch>
	);
}

/** Jumps to the schedule tab, where the set's agreed time can be moved. */
function RescheduleButton() {
	const { t } = useTranslation(["tournament"]);
	const [, setTab] = useSearchParam(matchPageSearchParams, "tab");

	return (
		<SendouButton
			variant="minimal"
			size="miniscule"
			icon={<CalendarClock size={16} />}
			onClick={() => setTab(TAB_KEYS.SCHEDULE)}
			data-testid="reschedule-button"
		>
			{t("tournament:match.schedule.reschedule")}
		</SendouButton>
	);
}

export function UndoReportButton(props: { scoreSum: number }) {
	const { t } = useTranslation(["q"]);
	const match = useMatch();

	return (
		<SendouButton
			variant="minimal-destructive"
			size="miniscule"
			icon={<Undo2 size={16} />}
			isPending={match.mutations.undoReportScore.pending()}
			isDisabled={props.scoreSum === 0}
			onClick={() => {
				void match.mutations.undoReportScore({
					...match.ref(),
					position: props.scoreSum - 1,
				});
			}}
			testId="undo-score-button"
		>
			{t("q:match.undoReport")}
		</SendouButton>
	);
}

/** The weapon reporter's props, `null` when the viewer has nothing to report. */
function useTournamentWeaponReport(args: {
	data: Accessor<TournamentMatchData>;
	viewerUserId: Accessor<number | undefined>;
	weaponReportingOpen: Accessor<boolean>;
}): Accessor<WeaponReporterProps | null> {
	const tournament = useTournament();
	const match = useMatch();

	function viewerPlayedMap(mapIndex: number) {
		const viewerUserId = args.viewerUserId();
		if (viewerUserId === undefined) return false;

		// a played map remembers its roster, the map still to be played goes by the roster as it stands now
		const result = args.data().results[mapIndex];
		if (result) {
			return result.participants.some((p) => p.userId === viewerUserId);
		}

		const team = tournament().teamMemberOfByUser({ id: viewerUserId });
		if (!team) return false;

		const activeRoster =
			tournamentTeamToActiveRosterUserIds(
				team,
				tournament().minMembersPerTeam,
			) ?? team.memberUserIds;

		return activeRoster.includes(viewerUserId);
	}

	const weaponReportMaps = () => {
		const data = args.data();
		const playOrderMaps = (data.mapList ?? []).filter(
			(m) => !m.bannedByTournamentTeamId,
		);
		const reportedCount = data.results.length;

		return playOrderMaps
			.slice(0, reportedCount + 1)
			.map((m, mapIndex) => ({ mapIndex, stageId: m.stageId, mode: m.mode }))
			.filter(({ mapIndex }) => viewerPlayedMap(mapIndex));
	};

	const pastReported = () => {
		const data = args.data();
		const viewerUserId = args.viewerUserId();

		return data.reportedWeapons && viewerUserId !== undefined
			? data.reportedWeapons
					.filter((w) => w.userId === viewerUserId)
					.map((w) => ({ mapIndex: w.mapIndex, weaponSplId: w.weaponSplId }))
			: [];
	};

	const weaponReport = useMatchWeaponReport(
		() => ({
			maps: weaponReportMaps(),
			pastReported: pastReported(),
			weaponPoolIds: args.data().viewerWeaponPoolIds ?? undefined,
		}),
		{
			report: (report) => mutations.reportWeapon({ ...match.ref(), ...report }),
			undo: (undo) => mutations.undoWeaponReport({ ...match.ref(), ...undo }),
		},
	);

	const isVisible = () => {
		const viewerUserId = args.viewerUserId();
		if (viewerUserId === undefined) return false;
		if (!args.weaponReportingOpen()) return false;

		const isParticipant = args
			.data()
			.match.players.some((p) => p.id === viewerUserId);
		if (!isParticipant) return false;

		return weaponReportMaps().length > 0;
	};

	return () => (isVisible() ? weaponReport : null);
}

function buildSetEndingData({
	teams,
	scores,
	results,
	opponentOneId,
}: {
	teams: [MatchPageTeam, MatchPageTeam];
	scores: [number, number];
	results: TournamentMatchData["results"];
	opponentOneId: number;
}) {
	const [teamOne, teamTwo] = teams;

	const memberToCommonUser = (m: {
		userId: number;
		username: string;
		customUrl: string | null;
		avatar: string | null;
	}): CommonUser => ({
		id: m.userId,
		username: m.username,
		customUrl: m.customUrl,
		avatar: m.avatar,
	});

	const teamOneMembersMap = new Map(
		teamOne.members.map((m) => [m.userId, memberToCommonUser(m)]),
	);
	const teamTwoMembersMap = new Map(
		teamTwo.members.map((m) => [m.userId, memberToCommonUser(m)]),
	);

	const previousMaps = results.map((result) => {
		const alphaParticipants: CommonUser[] = [];
		const bravoParticipants: CommonUser[] = [];

		for (const p of result.participants) {
			const user =
				teamOneMembersMap.get(p.userId) ?? teamTwoMembersMap.get(p.userId);
			if (!user) continue;

			if (p.tournamentTeamId === opponentOneId) {
				alphaParticipants.push(user);
			} else {
				bravoParticipants.push(user);
			}
		}

		return {
			stageId: result.stageId,
			mode: result.mode,
			timestamp: databaseTimestampToJavascriptTimestamp(result.createdAt),
			winner:
				result.winnerTeamId === opponentOneId
					? ("ALPHA" as const)
					: ("BRAVO" as const),
			rosters: {
				alpha: alphaParticipants,
				bravo: bravoParticipants,
			},
			ko: result.ko !== null ? Boolean(result.ko) : undefined,
		};
	});

	const activeRosterUsers = (team: MatchPageTeam): CommonUser[] => {
		const activeIds = team.activeRosterUserIds;
		const members = activeIds
			? team.members.filter((m) => activeIds.includes(m.userId))
			: team.members;
		return members.map(memberToCommonUser);
	};

	return {
		teams: {
			alpha: {
				name: teamOne.name,
				avatar: teamOne.logoUrl ?? undefined,
			},
			bravo: {
				name: teamTwo.name,
				avatar: teamTwo.logoUrl ?? undefined,
			},
		},
		score: { alpha: scores[0], bravo: scores[1] },
		maps: previousMaps,
		currentRosters: {
			alpha: activeRosterUsers(teamOne),
			bravo: activeRosterUsers(teamTwo),
		},
	};
}
