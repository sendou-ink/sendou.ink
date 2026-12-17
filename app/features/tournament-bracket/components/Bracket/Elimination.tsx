import * as React from "react";
import { useLocation } from "react-router";
import { TOURNAMENT } from "../../../tournament/tournament-constants";
import type { Bracket as BracketType } from "../../core/Bracket";
import type { MatchExitGroupsById } from "../../core/Bracket/Bracket";
import * as BracketViewport from "../../core/BracketViewport";
import * as EliminationLayout from "../../core/EliminationLayout";
import { getRounds } from "../../core/rounds";
import type { BracketsPageState } from "../../routes/to.$id.brackets";
import {
	BracketCollapsedRounds,
	BracketColumn,
	BracketColumnMatches,
	BracketColumns,
} from "./BracketColumns";
import { Match, matchExitLabel } from "./Match";
import { RoundHeader } from "./RoundHeader";
import { useRoundPager } from "./RoundPager";
import { useBracketSpoilerCensor } from "./useBracketSpoilerCensor";

interface EliminationBracketSideProps {
	bracket: BracketType;
	type: "winners" | "losers" | "single";
	/** Group shown of a bracket split into groups, defaults to the first. */
	groupId?: number;
	isExpanded?: boolean;
	/** Shows the rounds hidden as finished when not expanded. */
	onExpand?: () => void;
	exitGroups?: MatchExitGroupsById;
	/** The viewer's team, whose round the side opens at below 600px. */
	teamId?: number | null;
}

// must match --match-height in index.module.css and the match gap in BracketColumns.module.css
const MATCH_HEIGHT = 55;
const GAP = 32;
const MATCH_SPACING = MATCH_HEIGHT + GAP;

export function EliminationBracketSide(props: EliminationBracketSideProps) {
	const { censored, matchCensorLevel } = useBracketSpoilerCensor();
	const location = useLocation();
	const scrollToMatchId = (location.state as BracketsPageState | null)
		?.scrollToMatchId;
	const rounds = getRounds({
		type: props.type,
		bracketData: props.bracket.data,
		groupId: props.groupId ?? props.bracket.data.group[0]?.id,
	});
	const exitDestinations = props.bracket.matchExitDestinations();
	const firstMatchOfGroup = props.bracket.data.match.find(
		(match) => match.roundId === rounds[0]?.id,
	);

	const layout = EliminationLayout.resolve({
		rounds,
		bracketData: props.bracket.data,
		isCompactified: !props.isExpanded,
	});
	const roundIdsHiddenEverywhere = new Set([
		...layout.hiddenRoundIds,
		...rounds
			.filter(
				(round) =>
					censored && round.name === TOURNAMENT.ROUND_NAMES.BRACKET_RESET,
			)
			.map((round) => round.id),
	]);
	const pagerRounds = rounds.filter(
		(round) => !roundIdsHiddenEverywhere.has(round.id),
	);

	const focus = BracketViewport.focus({
		roundIds: props.bracket.preview ? [] : pagerRounds.map((round) => round.id),
		matches: props.bracket.data.match,
		teamId: props.teamId ?? null,
	});
	const focusRoundId =
		roundIdOfMatch(props.bracket, scrollToMatchId) ??
		focus.ownMatch?.roundId ??
		focus.liveRoundIds[0];
	const sideRef = React.useRef<HTMLDivElement>(null);
	const stripRef = React.useRef<HTMLDivElement>(null);
	const pager = useRoundPager({
		sideRef,
		stripRef,
		roundIds: pagerRounds.map((round) => round.id),
		initialIdx: Math.max(
			0,
			pagerRounds.findIndex((round) => round.id === focusRoundId),
		),
	});

	const hiddenRoundIds = roundIdsHiddenEverywhere;
	const visibleRounds = pagerRounds;
	// below 600px the tree lines up from the round in focus, the ones before it plain lists, see `useRoundPager`
	const baseRound =
		(pager.isEnabled ? pagerRounds[pager.focusIdx] : undefined) ??
		visibleRounds[0];
	const isBeforeFocus = (roundId: number) =>
		pager.isEnabled &&
		pagerRounds.findIndex((round) => round.id === roundId) < pager.focusIdx;
	const compactedFirstRoundId =
		layout.compactedFirstRoundId === baseRound?.id
			? layout.compactedFirstRoundId
			: null;
	const baseRoundMatchCountRaw = props.bracket.data.match.filter(
		(match) => match.roundId === baseRound?.id,
	).length;

	const baseRoundMatchCount =
		compactedFirstRoundId !== null
			? baseRoundMatchCountRaw / 2
			: baseRoundMatchCountRaw;

	const collapsedRoundCount = layout.hiddenRoundIds.size;

	return (
		<div ref={sideRef}>
			<BracketColumns
				ref={stripRef}
				paged
				roundCount={visibleRounds.length + (collapsedRoundCount > 0 ? 1 : 0)}
			>
				{collapsedRoundCount > 0 ? (
					<BracketCollapsedRounds
						count={collapsedRoundCount}
						onExpand={props.onExpand}
					/>
				) : null}
				{rounds.flatMap((round, roundIdx) => {
					const bestOf = round.maps?.count;

					const matches = EliminationLayout.matchesOfRound({
						roundId: round.id,
						bracketData: props.bracket.data,
						compactedFirstRoundId,
					});

					const isLastRound = roundIdx === rounds.length - 1;
					const nextRound = rounds[roundIdx + 1];
					const nextRoundMatchCount = nextRound
						? props.bracket.data.match.filter(
								(match) => match.roundId === nextRound.id,
							).length
						: 0;

					const someMatchOngoing = matches.some(
						(match) => match.opponent1 && match.opponent2 && !match.winnerSide,
					);

					if (hiddenRoundIds.has(round.id)) return null;

					const atLeastOneColumnHidden = rounds
						.slice(0, roundIdx)
						.some((previousRound) => hiddenRoundIds.has(previousRound.id));
					const isListOnly = isBeforeFocus(round.id);

					const exitLabelLengths = matches.flatMap((match) => {
						const destinations = exitDestinations.get(match.id);
						if (!match.opponent1 || !match.opponent2 || !destinations)
							return [];

						return (["winner", "loser"] as const).flatMap((type) => {
							const bracketIdx = destinations[type];
							const bracketName =
								bracketIdx === null
									? null
									: props.bracket.tournament.bracketsMeta[bracketIdx]?.name;

							return bracketName
								? [matchExitLabel(bracketName, type).length]
								: [];
						});
					});

					return (
						<BracketColumn
							key={round.id}
							roundId={round.id}
							isBeforeFocus={isListOnly}
							longestExitLabelLength={Math.max(0, ...exitLabelLengths)}
						>
							<RoundHeader
								roundId={round.id}
								bracketIdx={props.bracket.idx}
								name={round.name}
								bestOf={bestOf}
								showInfos={someMatchOngoing}
								maps={round.maps}
							/>
							<BracketColumnMatches
								topBye={
									!atLeastOneColumnHidden &&
									baseRound?.id === visibleRounds[0]?.id &&
									compactedFirstRoundId === null &&
									(props.type === "winners" || props.type === "single") &&
									(!firstMatchOfGroup?.opponent1 ||
										!firstMatchOfGroup?.opponent2)
								}
							>
								{matches.map((match, matchIdx) => {
									const lineType = (() => {
										if (isLastRound || isListOnly) return "none" as const;
										if (
											nextRound?.name ===
											TOURNAMENT.ROUND_NAMES.THIRD_PLACE_MATCH
										)
											return "none" as const;
										if (nextRound && hiddenRoundIds.has(nextRound.id))
											return "none" as const;
										if (nextRoundMatchCount === matches.length)
											return "straight" as const;
										return matchIdx % 2 === 0
											? ("curve-down" as const)
											: ("curve-up" as const);
									})();

									const verticalExtend = (() => {
										if (matches.length <= 1) return undefined;
										if (nextRoundMatchCount === matches.length)
											return undefined;

										const spreadFactor = baseRoundMatchCount / matches.length;
										return GAP / 2 + (spreadFactor - 1) * (MATCH_SPACING / 2);
									})();

									return (
										<Match
											key={match.id}
											match={match}
											roundNumber={round.number}
											isPreview={props.bracket.preview}
											showSimulation={
												round.name !== TOURNAMENT.ROUND_NAMES.BRACKET_RESET
											}
											bracket={props.bracket}
											type={
												round.name === TOURNAMENT.ROUND_NAMES.GRAND_FINALS ||
												round.name === TOURNAMENT.ROUND_NAMES.BRACKET_RESET
													? "grands"
													: props.type === "winners"
														? "winners"
														: props.type === "losers"
															? "losers"
															: undefined
											}
											spoilerCensor={matchCensorLevel({
												bracketType:
													props.type === "single"
														? "single_elimination"
														: "double_elimination",
												roundName: round.name,
												roundNumber: round.number,
												roundIdx,
												matchType:
													round.name === TOURNAMENT.ROUND_NAMES.GRAND_FINALS ||
													round.name === TOURNAMENT.ROUND_NAMES.BRACKET_RESET
														? "grands"
														: props.type === "losers"
															? "losers"
															: "winners",
											})}
											lineType={lineType}
											lineVerticalExtend={verticalExtend}
											exitDestinations={exitDestinations.get(match.id)}
											exitGroups={props.exitGroups?.[match.id]}
										/>
									);
								})}
							</BracketColumnMatches>
						</BracketColumn>
					);
				})}
			</BracketColumns>
		</div>
	);
}

function roundIdOfMatch(bracket: BracketType, matchId?: number) {
	if (typeof matchId !== "number") return undefined;

	return bracket.data.match.find((match) => match.id === matchId)?.roundId;
}
