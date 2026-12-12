import { For, Show } from "solid-js";
import type { Bracket as BracketType } from "../../core/Bracket";
import {
	BracketColumn,
	BracketColumnMatches,
	BracketColumns,
} from "./BracketColumns";
import { bracketGroups } from "./GroupTabs";
import { Match } from "./Match";
import { PlacementsTable } from "./PlacementsTable";
import { RoundHeader } from "./RoundHeader";
import { useBracketSpoilerCensor } from "./useBracketSpoilerCensor";

export function RoundRobinBracket(props: {
	bracket: BracketType;
	/** The viewer's team, highlighted in the matches it plays. */
	teamId?: number | null;
}) {
	const { censored, matchCensorLevel } = useBracketSpoilerCensor();
	const groups = () => bracketGroups(props.bracket);

	return (
		<div class="stack xl">
			<For each={groups()} keyed={(group) => group.groupId}>
				{(group) => {
					const rounds = () =>
						props.bracket.data.round.filter(
							(r) => r.groupId === group().groupId,
						);

					const allMatchesFinished = () =>
						rounds().every((round) => {
							const matches = props.bracket.data.match.filter(
								(match) => match.roundId === round.id,
							);

							return matches.every(
								(match) =>
									!match.opponent1 || !match.opponent2 || match.winnerSide,
							);
						});

					return (
						<div class="stack lg ml-6">
							<h2 class="text-lg">{`Group ${group().letters}`}</h2>
							<BracketColumns roundCount={rounds().length}>
								<For each={rounds()} keyed={(round) => round.id}>
									{(round) => {
										const matches = () =>
											props.bracket.data.match.filter(
												(match) => match.roundId === round().id,
											);

										const someMatchOngoing = () =>
											matches().some(
												(match) =>
													match.opponent1 &&
													match.opponent2 &&
													!match.winnerSide,
											);

										return (
											<BracketColumn>
												<RoundHeader
													roundId={round().id}
													bracketIdx={props.bracket.idx}
													name={`Round ${round().number}`}
													bestOf={round().maps?.count}
													showInfos={someMatchOngoing()}
													maps={round().maps}
												/>
												<BracketColumnMatches>
													<For each={matches()} keyed={(match) => match.id}>
														{(match) => (
															<Show
																when={match().opponent1 && match().opponent2}
															>
																<Match
																	match={match()}
																	roundNumber={round().number}
																	isPreview={props.bracket.preview}
																	showSimulation={false}
																	bracket={props.bracket}
																	type="groups"
																	group={group().letters}
																	spoilerCensor={matchCensorLevel({
																		bracketType: "round_robin",
																		roundNumber: round().number,
																		roundIdx: 0,
																		matchType: "groups",
																	})}
																	ownTeamId={props.teamId}
																/>
															</Show>
														)}
													</For>
												</BracketColumnMatches>
											</BracketColumn>
										);
									}}
								</For>
							</BracketColumns>
							{censored() ? null : (
								<PlacementsTable
									bracket={props.bracket}
									groupId={group().groupId}
									allMatchesFinished={Boolean(allMatchesFinished())}
								/>
							)}
						</div>
					);
				}}
			</For>
		</div>
	);
}
