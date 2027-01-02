import { createMemo, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { useUser } from "~/features/auth/core/user";
import {
	useBracketExpanded,
	useTournament,
} from "~/features/tournament/tournament-context";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { MatchData as MatchType } from "~/features/tournament-bracket/core/engine/types";
import { useMutation } from "~/hooks/useMutation";
import { earliest } from "~/utils/dates";
import * as mutations from "../../api/tournament-bracket-mutations";
import type { Bracket as BracketType } from "../../core/Bracket";
import { bracketGroups, GroupTabs } from "./GroupTabs";
import { Match } from "./Match";
import { PlacementsTable } from "./PlacementsTable";
import { RoundHeader } from "./RoundHeader";
import { useBracketSpoilerCensor } from "./useBracketSpoilerCensor";

export function SwissBracket(props: {
	bracket: BracketType;
	bracketIdx: number;
	/** Group whose matches were loaded, null when every group's were. */
	groupId?: number | null;
	/** The viewer's team, highlighted in the matches it plays. */
	teamId?: number | null;
}) {
	const user = useUser();
	const tournament = useTournament();
	const { bracketExpanded } = useBracketExpanded();
	const { censored, matchCensorLevel } = useBracketSpoilerCensor();
	const advanceBracket = useMutation(mutations.advanceBracket);
	const unadvanceBracket = useMutation(mutations.unadvanceBracket);

	const groups = () => bracketGroups(props.bracket);
	// group of the shipped matches rather than the search param's, so a switch shows once its matches loaded
	const selectedGroupId = () => props.groupId ?? groups()[0].groupId;

	const selectedGroup = () =>
		groups().find((g) => g.groupId === selectedGroupId())!;

	const rounds = createMemo(() =>
		props.bracket.data.round.filter((r) => r.groupId === selectedGroupId()),
	);

	const matchesOfRound = (roundId: number) =>
		props.bracket.data.match.filter(
			(match) =>
				match.roundId === roundId && match.groupId === selectedGroupId(),
		);

	const someMatchOngoing = (matches: MatchType[]) =>
		matches.some(
			(match) => match.opponent1 && match.opponent2 && !match.winnerSide,
		);

	const allRoundsFinished = () => {
		for (const round of rounds()) {
			const matches = matchesOfRound(round.id);

			if (matches.length === 0 || someMatchOngoing(matches)) {
				return false;
			}
		}

		return true;
	};

	// early advance: the group can run out of teams before every round is played
	const groupHasActiveTeams = () =>
		Engine.groupHasActiveTeams(props.bracket.data, {
			groupId: selectedGroupId(),
			standings: props.bracket.liveStandings,
			settings: props.bracket.settings,
		});

	const isOrganizer = () => tournament().isOrganizer(user());

	const roundThatCanBeStartedId = () => {
		if (props.bracket.preview) return undefined;
		if (!groupHasActiveTeams()) return undefined;

		for (const round of rounds()) {
			const matches = matchesOfRound(round.id);

			if (someMatchOngoing(matches) && matches.length > 0) {
				return undefined;
			}

			if (matches.length === 0) {
				return round.id;
			}
		}

		return;
	};

	return (
		<div class="stack xl">
			<div class="stack lg">
				<GroupTabs
					bracket={props.bracket}
					selectedGroupId={selectedGroupId()}
				/>
				<div class="stack lg">
					<For each={rounds()} keyed={(round) => round.id}>
						{(round, roundI) => {
							const matches = createMemo(() => matchesOfRound(round().id));

							const isShown = () => {
								if (matches().length === 0 && !groupHasActiveTeams()) {
									return false;
								}

								return !(
									matches().length > 0 &&
									!bracketExpanded() &&
									!someMatchOngoing(matches()) &&
									roundI() !== rounds().length - 1
								);
							};

							const canBeStarted = () =>
								roundThatCanBeStartedId() === round().id;

							const ongoingMatches = () =>
								matches().filter(
									(m) => m.opponent1 && m.opponent2 && !m.winnerSide,
								);
							const roundStartedAt = () => {
								const [firstStartedAt, ...otherStartedAts] =
									ongoingMatches().flatMap((match) => match.startedAt ?? []);

								return firstStartedAt
									? earliest(firstStartedAt, ...otherStartedAts)
									: null;
							};

							const teamWithBye = () => {
								const teamWithByeId = matches().find((m) => !m.opponent2)
									?.opponent1?.id;

								return teamWithByeId
									? tournament().teamById(teamWithByeId)
									: null;
							};

							return (
								<Show when={isShown()}>
									<div class={matches().length > 0 ? "stack md-plus" : "stack"}>
										<div class="stack sm horizontal">
											<RoundHeader
												roundId={round().id}
												bracketIdx={props.bracket.idx}
												name={`Round ${round().number}`}
												bestOf={round().maps?.count}
												showInfos={someMatchOngoing(matches())}
												maps={round().maps}
												roundStartedAt={roundStartedAt()}
												matches={ongoingMatches()}
											/>
											{canBeStarted() && isOrganizer() ? (
												<SendouButton
													testId="start-round-button"
													isPending={advanceBracket.pending()}
													onClick={() =>
														void advanceBracket({
															tournamentId: tournament().ctx.id,
															groupId: selectedGroupId(),
															bracketIdx: props.bracketIdx,
														})
													}
												>
													Start round
												</SendouButton>
											) : null}
											{someMatchOngoing(matches()) &&
											isOrganizer() &&
											roundI() > 0 ? (
												<FormWithConfirm
													dialogHeading={`Delete all matches of round ${round().number}?`}
													onConfirm={() =>
														void unadvanceBracket({
															tournamentId: tournament().ctx.id,
															groupId: selectedGroupId(),
															roundId: round().id,
															bracketIdx: props.bracketIdx,
														})
													}
												>
													<SendouButton
														variant="minimal-destructive"
														class="small-text mb-4"
														size="small"
														testId="reset-round-button"
													>
														Reset round
													</SendouButton>
												</FormWithConfirm>
											) : null}
										</div>
										<div class="stack horizontal md lg-row flex-wrap">
											{matches().length === 0 &&
											!(canBeStarted() && isOrganizer()) ? (
												<div class="text-lighter text-md font-bold">
													{canBeStarted()
														? "Waiting for the organizer to start the round"
														: "Waiting for the previous round to finish"}
												</div>
											) : null}
											<For each={matches()} keyed={(match) => match.id}>
												{(match) => (
													<Show when={match().opponent1 && match().opponent2}>
														<Match
															match={match()}
															roundNumber={round().number}
															isPreview={props.bracket.preview}
															showSimulation={false}
															bracket={props.bracket}
															type="groups"
															group={selectedGroup().letters}
															hideMatchTimer
															spoilerCensor={matchCensorLevel({
																bracketType: "swiss",
																roundNumber: round().number,
																roundIdx: roundI(),
																matchType: "groups",
															})}
															ownTeamId={props.teamId}
														/>
													</Show>
												)}
											</For>
										</div>
										{teamWithBye() && !(censored() && round().number > 1) ? (
											<div
												class="text-xs text-lighter font-semi-bold"
												data-testid="bye-team"
											>
												BYE: {teamWithBye()?.name}
											</div>
										) : null}
									</div>
								</Show>
							);
						}}
					</For>
				</div>
				{censored() ? null : (
					<PlacementsTable
						bracket={props.bracket}
						groupId={selectedGroupId()}
						allMatchesFinished={allRoundsFinished()}
					/>
				)}
			</div>
		</div>
	);
}
