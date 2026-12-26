import { createMemo, createSignal, For, Show } from "solid-js";
import { Check, SquarePen, X } from "~/components/icons/lucide";
import { DroppedOutPopover } from "~/features/tournament/components/DroppedOutPopover";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMutation } from "~/hooks/useMutation";
import { invariant } from "~/utils/invariant";
import { SendouButton } from "../../../../components/elements/Button";
import { logger } from "../../../../utils/logger";
import { tournamentTeamPage } from "../../../../utils/urls";
import { useUser } from "../../../auth/core/user";
import * as mutations from "../../api/tournament-bracket-mutations";
import type { Bracket, Standing } from "../../core/Bracket";
import * as Swiss from "../../core/engine/swiss/team-status";
import * as Progression from "../../core/Progression";
import type { BracketMeta } from "../../core/Tournament";
import styles from "./PlacementsTable.module.css";

export function PlacementsTable(props: {
	groupId: number;
	bracket: Bracket;
	allMatchesFinished: boolean;
}) {
	const user = useUser();

	const standings = createMemo(() =>
		props.bracket.liveStandings.filter((s) => s.groupId === props.groupId),
	);

	const destinationBracket = (standing: Standing, placement: number) => {
		const bracket = props.bracket;
		if (bracket.type === "swiss" && bracket.settings?.advanceThreshold) {
			const stats = standing.stats;
			invariant(stats);

			return Swiss.calculateTeamStatus({
				advanceThreshold: bracket.settings.advanceThreshold,
				losses: stats.setLosses,
				wins: stats.setWins,
				roundCount: bracket.swissRoundCount,
			}) === "advanced"
				? bracket.tournament.bracketsMeta.find((otherBracket) =>
						otherBracket.sources?.some(
							(source) => source.bracketIdx === bracket.idx,
						),
					)
				: undefined;
		}

		return bracket.tournament.bracketsMeta.find(
			(b) =>
				b.idx ===
				Progression.destinationByPlacement({
					sourceBracketIdx: bracket.idx,
					placement,
					progression: bracket.tournament.ctx.settings.bracketProgression,
				}),
		);
	};

	const possibleDestinationBrackets = createMemo(() =>
		Progression.destinationsFromBracketIdx(
			props.bracket.idx,
			props.bracket.tournament.ctx.settings.bracketProgression,
		).map((idx) => props.bracket.tournament.bracketsMeta[idx]),
	);
	const canEditDestination = () => {
		if (possibleDestinationBrackets().length === 0) return false;

		const allDestinationsPreview = possibleDestinationBrackets().every(
			(b) => b.preview,
		);

		return (
			props.bracket.tournament.isOrganizer(user()) &&
			allDestinationsPreview &&
			props.allMatchesFinished
		);
	};

	const standingsTable = (tableStandings: () => Standing[]) => (
		<StandingsTable
			bracket={props.bracket}
			standings={tableStandings()}
			destinationBracket={destinationBracket}
			possibleDestinationBrackets={possibleDestinationBrackets()}
			canEditDestination={canEditDestination()}
			allMatchesFinished={props.allMatchesFinished}
		/>
	);

	const aStandings = () => standings().filter((s) => s.team.abDivision === 0);
	const bStandings = () => standings().filter((s) => s.team.abDivision === 1);

	return (
		<Show
			when={props.bracket.settings?.hasAbDivisions}
			fallback={
				<Show when={standings().length > 0}>{standingsTable(standings)}</Show>
			}
		>
			<Show when={aStandings().length > 0 || bStandings().length > 0}>
				<div class="stack lg">
					{aStandings().length > 0 ? standingsTable(aStandings) : null}
					{bStandings().length > 0 ? standingsTable(bStandings) : null}
				</div>
			</Show>
		</Show>
	);
}

function StandingsTable(props: {
	bracket: Bracket;
	standings: Standing[];
	destinationBracket: (
		standing: Standing,
		placement: number,
	) => BracketMeta | undefined;
	possibleDestinationBrackets: BracketMeta[];
	canEditDestination: boolean;
	allMatchesFinished: boolean;
}) {
	const advanceThreshold = () => props.bracket.settings?.advanceThreshold;
	const qualifiedDividerIdx = createMemo(() => {
		const threshold = advanceThreshold();

		return threshold
			? props.standings.findIndex((s) => s.stats && s.stats.setWins < threshold)
			: -1;
	});
	const eliminationThreshold = () => {
		const threshold = advanceThreshold();

		return threshold
			? Swiss.eliminationThreshold({
					roundCount: props.bracket.swissRoundCount,
					advanceThreshold: threshold,
				})
			: null;
	};
	const eliminatedDividerIdx = createMemo(() => {
		const threshold = advanceThreshold();

		return threshold
			? props.standings.findIndex(
					(s) =>
						s.stats &&
						Swiss.calculateTeamStatus({
							advanceThreshold: threshold,
							losses: s.stats.setLosses,
							wins: s.stats.setWins,
							roundCount: props.bracket.swissRoundCount,
						}) === "eliminated",
				)
			: -1;
	});
	const teamSeedAndDestinationColumnCount = 3;
	const columnCount = () =>
		props.bracket.tiebreakers.length +
		teamSeedAndDestinationColumnCount +
		(props.canEditDestination ? 1 : 0);

	return (
		<table
			class={styles.rrPlacementsTable}
			{...{ cellspacing: "0" }}
			data-testid="rr-standings-table"
		>
			<thead>
				<tr>
					<th>Team</th>
					<For
						each={props.bracket.tiebreakers}
						keyed={(tiebreaker) => tiebreaker.label}
					>
						{(tiebreaker) => (
							<th>
								<abbr title={tiebreaker().description}>
									{tiebreaker().label}
								</abbr>
							</th>
						)}
					</For>
					<th>Seed</th>
					<th />
					{props.canEditDestination ? <th /> : null}
				</tr>
			</thead>
			<tbody>
				<For each={props.standings} keyed={(s) => s.team.id}>
					{(s, i) => (
						<Show when={s().stats} fallback={missingStats(s().team)}>
							{(stats) => {
								const team = () =>
									props.bracket.tournament.teamById(s().team.id);

								const dest = () => props.destinationBracket(s(), i() + 1);

								const overridenDestinationBracket = () => {
									const overridenDestination =
										props.bracket.tournament.ctx.bracketProgressionOverrides.find(
											(override) =>
												override.sourceBracketIdx === props.bracket.idx &&
												override.tournamentTeamId === s().team.id,
										);

									return overridenDestination
										? props.bracket.tournament.bracketMetaByIdx(
												overridenDestination.destinationBracketIdx,
											)
										: undefined;
								};

								const key = () => {
									const overriden = overridenDestinationBracket();
									if (overriden === null) {
										return `${s().team.id}-null`;
									}

									return `${s().team.id}-${overriden?.idx}`;
								};

								const renderQualifiedRow = () => i() === qualifiedDividerIdx();
								const renderEliminatedRow = () =>
									i() === eliminatedDividerIdx();

								return (
									<>
										{renderQualifiedRow() ? (
											<SwissDividerRow
												type="qualified"
												threshold={props.bracket.settings!.advanceThreshold!}
												columnCount={columnCount()}
											/>
										) : null}
										{renderEliminatedRow() && eliminationThreshold() ? (
											<SwissDividerRow
												type="eliminated"
												threshold={eliminationThreshold()!}
												columnCount={columnCount()}
											/>
										) : null}
										<tr>
											<td>
												<div class={styles.teamNameCell}>
													<a
														href={tournamentTeamPage({
															tournamentId: props.bracket.tournament.ctx.id,
															tournamentTeamId: s().team.id,
														})}
														class={styles.teamNameLink}
														title={s().team.name}
													>
														{s().team.name}
													</a>
													{s().team.droppedOut ? <DroppedOutPopover /> : null}
												</div>
											</td>
											<For
												each={props.bracket.tiebreakers}
												keyed={(tiebreaker) => tiebreaker.label}
											>
												{(tiebreaker) => (
													<td>
														<span>{tiebreaker().format(stats())}</span>
													</td>
												)}
											</For>
											<td>{team()?.seed}</td>
											<Show when={key()} keyed>
												{(_key) => (
													<EditableDestination
														source={props.bracket}
														destination={dest()}
														overridenDestination={overridenDestinationBracket()}
														possibleDestinations={
															props.possibleDestinationBrackets
														}
														allMatchesFinished={props.allMatchesFinished}
														canEditDestination={props.canEditDestination}
														tournamentTeamId={s().team.id}
														droppedOut={Boolean(s().team.droppedOut)}
													/>
												)}
											</Show>
										</tr>
										{eliminatedDividerIdx() === -1 &&
										i() === props.standings.length - 1 &&
										eliminationThreshold() ? (
											<SwissDividerRow
												type="eliminated"
												threshold={eliminationThreshold()!}
												columnCount={columnCount()}
											/>
										) : null}
									</>
								);
							}}
						</Show>
					)}
				</For>
			</tbody>
		</table>
	);
}

function missingStats(team: Standing["team"]) {
	logger.error("No stats for team", team);
	return null;
}

function EditableDestination(props: {
	source: Bracket;
	destination?: BracketMeta;
	overridenDestination?: BracketMeta | null;
	possibleDestinations: BracketMeta[];
	allMatchesFinished: boolean;
	canEditDestination: boolean;
	tournamentTeamId: number;
	droppedOut: boolean;
}) {
	const overrideProgression = useMutation(mutations.overrideBracketProgression);
	const [editingDestination, setEditingDestination] = createSignal(false);
	const [newDestinationIdx, setNewDestinationIdx] = createSeededSignal<
		number | null
	>(() => props.overridenDestination?.idx ?? props.destination?.idx ?? -1);

	const handleSubmit = () => {
		const destinationBracketIdx = newDestinationIdx();
		if (destinationBracketIdx === null) return;
		void overrideProgression({
			tournamentId: props.source.tournament.ctx.id,
			tournamentTeamId: props.tournamentTeamId,
			sourceBracketIdx: props.source.idx,
			destinationBracketIdx,
		});
	};

	const possibleDestinations = () =>
		["ELIMINATED", ...props.possibleDestinations] as const;

	return (
		<Show
			when={editingDestination()}
			fallback={
				<>
					{props.droppedOut ? (
						<td />
					) : props.allMatchesFinished &&
						props.overridenDestination &&
						props.overridenDestination.idx !== props.destination?.idx ? (
						<td class="text-theme font-bold">
							<a
								href={tournamentBracketsPage({
									tournamentId: props.source.tournament.ctx.id,
									bracketIdx: props.overridenDestination.idx,
								})}
								class={styles.destinationLink}
							>
								→ {props.overridenDestination.name}
							</a>
						</td>
					) : props.destination && props.overridenDestination !== null ? (
						<td class={{ "italic text-lighter": !props.allMatchesFinished }}>
							<a
								href={tournamentBracketsPage({
									tournamentId: props.source.tournament.ctx.id,
									bracketIdx: props.destination.idx,
								})}
								class={styles.destinationLink}
							>
								→ {props.destination.name}
							</a>
						</td>
					) : (
						<td />
					)}
					{props.canEditDestination && !props.droppedOut ? (
						<td>
							<SendouButton
								variant="minimal"
								icon={<SquarePen />}
								size="small"
								onClick={() => setEditingDestination(true)}
							/>
						</td>
					) : props.canEditDestination ? (
						<td />
					) : null}
				</>
			}
		>
			<td>
				<select
					value={String(newDestinationIdx())}
					onChange={(e) => setNewDestinationIdx(Number(e.currentTarget.value))}
				>
					<For
						each={possibleDestinations()}
						keyed={(b) => (b === "ELIMINATED" ? "ELIMINATED" : b.id)}
					>
						{(b) => {
							const value = () => {
								const destination = b();
								return destination === "ELIMINATED" ? -1 : destination.idx;
							};

							return (
								<option
									value={value()}
									selected={value() === newDestinationIdx()}
								>
									{(() => {
										const destination = b();
										return destination === "ELIMINATED"
											? "Eliminated"
											: destination.name;
									})()}
								</option>
							);
						}}
					</For>
				</select>
			</td>
			<td>
				<div class="stack horizontal xs">
					<SendouButton
						variant="minimal"
						icon={<Check />}
						size="small"
						isPending={overrideProgression.pending()}
						onClick={handleSubmit}
					/>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						icon={<X />}
						onClick={() => setEditingDestination(false)}
					/>
				</div>
			</td>
		</Show>
	);
}

function SwissDividerRow(props: {
	type: "qualified" | "eliminated";
	threshold: number;
	columnCount: number;
}) {
	const isQualified = () => props.type === "qualified";
	const message = () =>
		isQualified()
			? `Qualified (@ ${props.threshold} wins)`
			: `Eliminated (@ ${props.threshold} losses)`;

	return (
		<tr class={styles.standingsDividerRow}>
			<td colspan={props.columnCount} class={styles.standingsDivider}>
				<div
					class={[
						styles.standingsDividerContent,
						{
							[styles.standingsDividerQualified]: isQualified(),
							[styles.standingsDividerEliminated]: !isQualified(),
						},
					]}
				>
					<div class={styles.standingsDividerLine} />
					<span class={styles.standingsDividerText}>{message()}</span>
					<div class={styles.standingsDividerLine} />
				</div>
			</td>
		</tr>
	);
}
