import { type RouteProps, useIsRouting } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { sortableAttributes } from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouDialog } from "~/components/elements/Dialog";
import { InfoPopover } from "~/components/InfoPopover";
import { Table } from "~/components/Table";
import type { SeedingSnapshot } from "~/db/tables-json";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { useTournament } from "~/features/tournament/tournament-context";
import * as AbDivisions from "~/features/tournament-bracket/core/AbDivisions";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import { UserCard } from "~/features/user-card/components/UserCard";
import { useUnsavedChangesChecker } from "~/form/UnsavedChangesGuard";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import { arrayMove } from "~/utils/arrays";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ordinalToRoundedSp } from "../../mmr/mmr-utils";
import * as mutations from "../api/tournament-admin-mutations";
import * as queries from "../api/tournament-admin-queries";
import { createVerticalSort } from "../vertical-sort";
import styles from "./to.$id.admin.seeds.module.css";

export const route = defineFileRoute("/to/:id/admin/seeds", {
	preload: ({ params }) => void queries.tournamentAdminSeeds(params.id),
});

export const handle: SendouRouteHandle = {
	i18n: ["user", "q"],
};

const AB_DIVISION_RADIO_OPTIONS = [
	{ value: "unassigned", label: "Unassigned" },
	{ value: "0", label: "A" },
	{ value: "1", label: "B" },
] as const;

export default function TournamentAdminSeedsPage(
	props: RouteProps<"/to/:id/admin/seeds">,
) {
	const data = createMemo(() => queries.tournamentAdminSeeds(props.params.id));

	return <SeedsView data={data()} />;
}

function SeedsView(props: { data: queries.TournamentAdminSeedsData }) {
	const tournament = useTournament();
	const data = () => props.data;
	// the page's, as the dialogs remount once what they saved lands
	const updateStartingBrackets = useMutation(mutations.updateStartingBrackets);
	const updateAbDivisions = useMutation(mutations.updateAbDivisions);
	const isRouting = useIsRouting();
	// initialised once: later query data does not reset the order being edited
	const [localTeamOrder, setTeamOrder] = createSeededSignal<number[]>(() =>
		data().teams.map((t) => t.id),
	);
	const teamOrder = createMemo(
		() =>
			reconcileTeamOrder(
				localTeamOrder(),
				data().teams.map((t) => t.id),
			),
		{ equals: R.isDeepEqual },
	);
	const [activeTeamId, setActiveTeamId] = createSignal<number | null>(null);

	const sort = createVerticalSort<number>({
		ids: teamOrder,
		contextId: "team-seed-sorter",
		withOverlay: true,
		disabled: () => isRouting(),
		activation: (event) =>
			event.pointerType === "touch"
				? { delay: 200, tolerance: 5 }
				: { distance: 8 },
		onDragStart: (id) => setActiveTeamId(id),
		onDragEnd: () => setActiveTeamId(null),
		onDrop: (activeId, overId) => {
			const order = teamOrder();

			setTeamOrder(
				arrayMove(order, order.indexOf(activeId), order.indexOf(overId)),
			);
		},
	});

	const newTeamIds = createMemo(() =>
		computeNewTeamIds(data().teams, data().seedingSnapshot),
	);
	const newPlayersByTeam = createMemo(() =>
		computeNewPlayers(data().teams, data().seedingSnapshot),
	);
	const removedPlayersByTeam = createMemo(() =>
		computeRemovedPlayers(data().teams, data().seedingSnapshot),
	);

	const teamsSorted = createMemo(() => {
		const order = teamOrder();

		return [...data().teams].sort(
			(a, b) => order.indexOf(a.id) - order.indexOf(b.id),
		);
	});

	const activeTeam = () =>
		data().teams.find((team) => team.id === activeTeamId()) ?? null;

	const isOutOfOrder = (
		team: TournamentTeamFull,
		previousTeam?: TournamentTeamFull,
	) => {
		if (!previousTeam) return false;

		if (
			typeof team.avgSeedingSkillOrdinal === "number" &&
			typeof previousTeam.avgSeedingSkillOrdinal === "number"
		) {
			return team.avgSeedingSkillOrdinal > previousTeam.avgSeedingSkillOrdinal;
		}

		return Boolean(previousTeam.avgSeedingSkillOrdinal);
	};

	const noOrganizerSetSeeding = () => data().teams.every((team) => !team.seed);

	const handleSeedChange = (teamId: number, newSeed: number) => {
		if (newSeed < 1) return;

		const order = teamOrder();
		const clampedSeed = Math.min(newSeed, order.length);
		const currentIndex = order.indexOf(teamId);
		const targetIndex = clampedSeed - 1;

		if (currentIndex === targetIndex) return;

		const newOrder = [...order];
		newOrder.splice(currentIndex, 1);
		newOrder.splice(targetIndex, 0, teamId);
		setTeamOrder(newOrder);
	};

	const sortAllBySp = () => {
		const sortedTeams = [...data().teams].sort((a, b) => {
			if (
				a.avgSeedingSkillOrdinal !== null &&
				b.avgSeedingSkillOrdinal !== null
			) {
				return b.avgSeedingSkillOrdinal - a.avgSeedingSkillOrdinal;
			}
			if (a.avgSeedingSkillOrdinal !== null) return -1;
			if (b.avgSeedingSkillOrdinal !== null) return 1;
			return 0;
		});

		setTeamOrder(sortedTeams.map((t) => t.id));
	};

	// remounts the dialogs (dropping their unsaved edits) when the saved values change
	const startingBracketsKey = () =>
		`starting:${data()
			.teams.map((team) => `${team.id}-${team.startingBracketIdx ?? 0}`)
			.join()}`;
	const abDivisionsKey = () =>
		`ab:${data()
			.teams.map((team) => `${team.id}-${team.abDivision ?? -1}`)
			.join()}`;

	return (
		<div class="stack lg">
			<SeedAlert teamOrder={teamOrder()} teams={data().teams} />
			<div>
				{noOrganizerSetSeeding() ? (
					<div class="text-lighter text-xs">
						As long as you don't manually set the seeding, the teams are
						automatically sorted by their seeding points value as participating
						players change
					</div>
				) : (
					<SendouButton
						class={styles.orderButton}
						variant="minimal"
						size="small"
						type="button"
						onClick={sortAllBySp}
					>
						Sort all by SP
					</SendouButton>
				)}
			</div>
			{tournament().isMultiStartingBracket ? (
				<Show when={startingBracketsKey()} keyed>
					{(_key) => (
						<StartingBracketDialog
							teams={data().teams}
							save={updateStartingBrackets}
						/>
					)}
				</Show>
			) : null}
			{hasAbDivisionsStartingBracket(tournament()) ? (
				<>
					<Show when={abDivisionsKey()} keyed>
						{(_key) => (
							<AbDivisionsDialog
								teams={data().teams}
								save={updateAbDivisions}
							/>
						)}
					</Show>
					<AbDivisionImbalanceWarning />
				</>
			) : null}
			<ul class={styles.teamsList}>
				<li class={styles.headerRow}>
					<div />
					<div>Seed</div>
					<div />
					<div>Name</div>
					<div class="stack horizontal xxs">
						SP
						<InfoPopover tiny>
							Seeding point is a value that tracks players' head-to-head
							performances in tournaments. Ranked and unranked tournaments have
							different points.
						</InfoPopover>
					</div>
					<div>Players</div>
				</li>
				<For each={teamsSorted()} keyed={(team) => team.id}>
					{(team, i) => (
						<SeedingDraggable
							ref={(element) => sort.itemRef(element, team().id)}
							testId={`seed-team-${team().id}`}
							disabled={isRouting()}
							isActive={activeTeamId() === team().id}
							isDragging={sort.isDragging(team().id)}
							describedById={sort.describedById}
							style={sort.itemStyle(team().id)}
							onHandlePointerDown={(event) =>
								sort.onHandlePointerDown(event, team().id)
							}
							onHandleKeyDown={(event) =>
								sort.onHandleKeyDown(event, team().id)
							}
						>
							<RowContents
								team={team()}
								seed={i() + 1}
								teamSeedingSkill={{
									sp: team().avgSeedingSkillOrdinal
										? ordinalToRoundedSp(team().avgSeedingSkillOrdinal!)
										: null,
									outOfOrder: isOutOfOrder(team(), teamsSorted()[i() - 1]),
								}}
								isNewTeam={newTeamIds().has(team().id)}
								newPlayerIds={newPlayersByTeam().get(team().id)}
								removedPlayers={removedPlayersByTeam().get(team().id)}
								onSeedChange={(newSeed) => handleSeedChange(team().id, newSeed)}
							/>
						</SeedingDraggable>
					)}
				</For>
				<Show when={activeTeam()}>
					{(overlayTeam) => (
						<div style={sort.overlayStyle()}>
							<li class={[styles.teamCard, styles.overlay]}>
								<div class={styles.handleArea}>
									<button class={styles.dragHandle} type="button">
										☰
									</button>
								</div>
								<RowContents
									team={overlayTeam()}
									seed={teamOrder().indexOf(overlayTeam().id) + 1}
									teamSeedingSkill={{
										sp: overlayTeam().avgSeedingSkillOrdinal
											? ordinalToRoundedSp(
													overlayTeam().avgSeedingSkillOrdinal!,
												)
											: null,
										outOfOrder: false,
									}}
									onSeedChange={() => {}}
								/>
							</li>
						</div>
					)}
				</Show>
				<sort.Accessibility />
			</ul>
		</div>
	);
}

function SeedingDraggable(props: {
	ref: (element: HTMLLIElement) => void;
	disabled: boolean;
	children: JSX.Element;
	testId?: string;
	isActive: boolean;
	isDragging: boolean;
	describedById: string;
	style: JSX.CSSProperties | undefined;
	onHandlePointerDown: (event: PointerEvent) => void;
	onHandleKeyDown: (event: KeyboardEvent) => void;
}) {
	return (
		<li
			class={[
				styles.teamCard,
				{
					[styles.teamCardDragging]: props.isDragging,
					invisible: props.isActive,
				},
			]}
			style={props.style}
			ref={props.ref}
			data-testid={props.testId}
			{...sortableAttributes(props.describedById, () => props.isDragging)}
			aria-disabled={props.disabled ? "true" : "false"}
		>
			<div class={styles.handleArea}>
				<button
					class={styles.dragHandle}
					onPointerDown={(event) => props.onHandlePointerDown(event)}
					onKeyDown={(event) => props.onHandleKeyDown(event)}
					disabled={props.disabled}
					type="button"
					data-testid={`${props.testId}-handle`}
				>
					☰
				</button>
			</div>
			{props.children}
		</li>
	);
}

function StartingBracketDialog(props: {
	teams: TournamentTeamFull[];
	save: Mutation<Parameters<typeof mutations.updateStartingBrackets>, unknown>;
}) {
	const tournament = useTournament();

	const [isOpen, setIsOpen] = createSignal(false);
	// initialised once, the parent remounts this dialog when the saved starting brackets change
	const [teamStartingBrackets, setTeamStartingBrackets] = createSeededSignal<
		{ tournamentTeamId: number; startingBracketIdx: number }[]
	>(() =>
		props.teams.map((team) => ({
			tournamentTeamId: team.id,
			startingBracketIdx: team.startingBracketIdx ?? 0,
		})),
	);

	const teamCountOf = (bracketIdx: number) =>
		teamStartingBrackets().filter((t) => t.startingBracketIdx === bracketIdx)
			.length;

	const startingBrackets = () =>
		tournament()
			.ctx.settings.bracketProgression.flatMap((bracket, bracketIdx) =>
				!bracket.sources ? [bracketIdx] : [],
			)
			.map((bracketIdx) => tournament().bracketsMeta[bracketIdx]);

	return (
		<div>
			<SendouButton
				size="small"
				onClick={() => setIsOpen(true)}
				data-testid="set-starting-brackets"
			>
				Set starting brackets
			</SendouButton>
			<SendouDialog
				heading="Setting starting brackets"
				isOpen={isOpen()}
				onClose={() => setIsOpen(false)}
				isFullScreen
			>
				<div class="stack lg items-center">
					<div>
						<For each={startingBrackets()}>
							{(bracket) => (
								<div class="stack horizontal sm text-xs">
									<span>{bracket.name}</span>
									<span>({teamCountOf(bracket.idx)} teams)</span>
								</div>
							)}
						</For>
					</div>

					<Table>
						<thead>
							<tr>
								<th>Team</th>
								<th>Starting bracket</th>
							</tr>
						</thead>

						<tbody>
							<For each={props.teams}>
								{(team) => {
									const startingBracketIdx = () =>
										teamStartingBrackets().find(
											({ tournamentTeamId }) => tournamentTeamId === team.id,
										)!.startingBracketIdx;

									return (
										<tr>
											<td>{team.name}</td>
											<td>
												<select
													class="w-max"
													data-testid="starting-bracket-select"
													value={startingBracketIdx()}
													onChange={(e) => {
														const newBracketIdx = Number(e.currentTarget.value);
														setTeamStartingBrackets((current) =>
															current.map((t) =>
																t.tournamentTeamId === team.id
																	? { ...t, startingBracketIdx: newBracketIdx }
																	: t,
															),
														);
													}}
												>
													<For each={startingBrackets()}>
														{(bracket) => (
															<option
																value={bracket.idx}
																selected={bracket.idx === startingBracketIdx()}
															>
																{bracket.name}
															</option>
														)}
													</For>
												</select>
											</td>
										</tr>
									);
								}}
							</For>
						</tbody>
					</Table>
					<SendouButton
						size="big"
						testId="set-starting-brackets-submit-button"
						isPending={props.save.pending()}
						onClick={() =>
							void props.save({
								tournamentId: tournament().ctx.id,
								startingBrackets: teamStartingBrackets(),
							})
						}
					>
						Save
					</SendouButton>
				</div>
			</SendouDialog>
		</div>
	);
}

function hasAbDivisionsStartingBracket(tournament: Tournament) {
	return tournament.ctx.settings.bracketProgression.some(
		(bracket) => !bracket.sources && bracket.settings?.hasAbDivisions,
	);
}

function AbDivisionImbalanceWarning() {
	const tournament = useTournament();

	const warnings = () =>
		tournament()
			.ctx.settings.bracketProgression.map((bracket, bracketIdx) => {
				if (bracket.sources || !bracket.settings?.hasAbDivisions) return null;

				const checkedInTeams = tournament()
					.teamsOfStartingBracket(bracketIdx)
					.filter((team) => team.checkIns.length > 0);

				const { a, b } = AbDivisions.countByDivision(checkedInTeams);
				const diff = Math.abs(a - b);

				const teamsPerGroup =
					bracket.settings.teamsPerGroup ??
					TOURNAMENT.RR_DEFAULT_TEAM_COUNT_PER_GROUP;
				const groupCount = Math.max(
					1,
					Math.ceil(checkedInTeams.length / teamsPerGroup),
				);

				const tooImbalanced = diff > 1;
				const unevenWithMultipleGroups = diff === 1 && groupCount > 1;
				if (!tooImbalanced && !unevenWithMultipleGroups) return null;

				const prefix = tournament().isMultiStartingBracket
					? `${bracket.name}: `
					: "";
				const reason = tooImbalanced
					? "counts can differ by at most 1 to start bracket"
					: "uneven A/B is only allowed with a single group";

				return `${prefix}${a} checked-in A teams, ${b} checked-in B teams — ${reason}.`;
			})
			.filter((warning): warning is string => warning !== null);

	return (
		<Show when={warnings().length > 0}>
			<Alert variation="WARNING">
				<div
					data-testid="ab-divisions-imbalance-warning"
					class="stack xs text-xs"
				>
					<For each={warnings()}>{(warning) => <div>{warning}</div>}</For>
				</div>
			</Alert>
		</Show>
	);
}

type AbDivisionValue = 0 | 1 | null;

function AbDivisionsDialog(props: {
	teams: TournamentTeamFull[];
	save: Mutation<Parameters<typeof mutations.updateAbDivisions>, unknown>;
}) {
	const tournament = useTournament();
	const [isOpen, setIsOpen] = createSignal(false);
	// initialised once, the parent remounts this dialog when the saved divisions change
	const [teamAbDivisions, setTeamAbDivisions] = createSeededSignal<
		{ tournamentTeamId: number; abDivision: AbDivisionValue }[]
	>(() =>
		props.teams.map((team) => ({
			tournamentTeamId: team.id,
			abDivision:
				team.abDivision === 0 || team.abDivision === 1 ? team.abDivision : null,
		})),
	);

	const counts = () => AbDivisions.countByDivision(teamAbDivisions());

	return (
		<div>
			<SendouButton
				size="small"
				onClick={() => setIsOpen(true)}
				data-testid="set-ab-divisions"
			>
				Set A/B divisions
			</SendouButton>
			<SendouDialog
				heading="Setting A/B divisions"
				isOpen={isOpen()}
				onClose={() => setIsOpen(false)}
				isFullScreen
			>
				<div class="stack lg items-center">
					<div class="stack horizontal sm text-xs">
						<span>A: {counts().a}</span>
						<span>B: {counts().b}</span>
						<span>Unassigned: {counts().unassigned}</span>
					</div>

					<Table>
						<thead>
							<tr>
								<th>Team</th>
								<th>Division</th>
							</tr>
						</thead>
						<tbody>
							<For each={props.teams}>
								{(team) => {
									const abDivision = () =>
										teamAbDivisions().find(
											({ tournamentTeamId }) => tournamentTeamId === team.id,
										)!.abDivision;

									return (
										<tr>
											<td>{team.name}</td>
											<td data-testid="ab-division-radio-group">
												<SendouChipRadioGroup>
													{AB_DIVISION_RADIO_OPTIONS.map((option) => (
														<SendouChipRadio
															name={`ab-division-${team.id}`}
															value={option.value}
															checked={
																(abDivision() === null
																	? "unassigned"
																	: String(abDivision())) === option.value
															}
															onChange={(rawValue) => {
																const newDivision: AbDivisionValue =
																	rawValue === "unassigned"
																		? null
																		: (Number(rawValue) as 0 | 1);
																setTeamAbDivisions((current) =>
																	current.map((t) =>
																		t.tournamentTeamId === team.id
																			? { ...t, abDivision: newDivision }
																			: t,
																	),
																);
															}}
														>
															{option.label}
														</SendouChipRadio>
													))}
												</SendouChipRadioGroup>
											</td>
										</tr>
									);
								}}
							</For>
						</tbody>
					</Table>
					<SendouButton
						size="big"
						testId="set-ab-divisions-submit-button"
						isPending={props.save.pending()}
						onClick={() =>
							void props.save({
								tournamentId: tournament().ctx.id,
								abDivisions: teamAbDivisions(),
							})
						}
					>
						Save
					</SendouButton>
				</div>
			</SendouDialog>
		</div>
	);
}

function SeedAlert(props: {
	teamOrder: number[];
	teams: TournamentTeamFull[];
}) {
	const tournament = useTournament();
	const updateSeeds = useMutation(mutations.updateSeeds);
	const teamOrderChanged = createMemo(() => {
		const bracketIdxById = new Map(
			props.teams.map((team) => [team.id, team.startingBracketIdx ?? 0]),
		);
		const serverOrder = props.teams.map((team) => team.id);

		return R.unique([...bracketIdxById.values()]).some((startingBracketIdx) => {
			const idsOfBracket = (ids: number[]) =>
				ids.filter(
					(id) => (bracketIdxById.get(id) ?? 0) === startingBracketIdx,
				);

			return !R.isDeepEqual(
				idsOfBracket(props.teamOrder),
				idsOfBracket(serverOrder),
			);
		});
	});

	useUnsavedChangesChecker(() => !updateSeeds.pending() && teamOrderChanged());

	return (
		<div class={styles.form}>
			<Alert
				variation={teamOrderChanged() ? "WARNING" : "INFO"}
				action={
					<SendouButton
						isDisabled={!teamOrderChanged()}
						isPending={updateSeeds.pending()}
						size="small"
						testId="submit-button"
						onClick={() =>
							void updateSeeds({
								tournamentId: tournament().ctx.id,
								seeds: props.teamOrder,
							})
						}
					>
						Save seeds
					</SendouButton>
				}
			>
				{teamOrderChanged()
					? "You have unsaved changes to seeding"
					: "Drag teams to adjust their seeding"}
			</Alert>
		</div>
	);
}

function RowContents(props: {
	team: TournamentTeamFull;
	seed?: number;
	teamSeedingSkill: {
		sp: number | null;
		outOfOrder: boolean;
	};
	isNewTeam?: boolean;
	newPlayerIds?: Set<number>;
	removedPlayers?: Array<{ userId: number; username: string }>;
	onSeedChange?: (newSeed: number) => void;
}) {
	const [draft, setDraft] = createSignal<string | null>(null);
	const inputValue = () => draft() ?? String(props.seed ?? "");

	const handleInputBlur = () => {
		const newSeed = Number.parseInt(inputValue(), 10);
		if (!Number.isNaN(newSeed) && props.onSeedChange) {
			props.onSeedChange(newSeed);
		}
		setDraft(null);
	};

	return (
		<>
			<div class={styles.seedArea}>
				{props.seed !== undefined && props.onSeedChange ? (
					<input
						type="text"
						class={styles.seedInput}
						value={inputValue()}
						onInput={(e) => setDraft(e.currentTarget.value)}
						onBlur={handleInputBlur}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.currentTarget.blur();
							}
						}}
					/>
				) : (
					<div>{props.seed}</div>
				)}
			</div>
			<div class={styles.logoArea}>
				{props.team.logoUrl ? (
					<Avatar url={props.team.logoUrl} size="xxs" />
				) : null}
			</div>
			<div class={styles.nameArea}>
				<div class={styles.teamNameContainer}>
					<span class="truncate">{props.team.name}</span>
					{props.isNewTeam ? <span class={styles.newBadge}>NEW</span> : null}
				</div>
			</div>
			<div class={styles.spArea}>
				<div
					class={[
						styles.spValue,
						{ [styles.outOfOrder]: props.teamSeedingSkill.outOfOrder },
					]}
				>
					{props.teamSeedingSkill.sp}
				</div>
			</div>
			<div class={styles.playersArea}>
				<div class={styles.playersList}>
					<For each={props.removedPlayers ?? []}>
						{(player) => (
							<div class={[styles.playerBadge, styles.playerRemoved]}>
								<span class="truncate">{player.username}</span>
							</div>
						)}
					</For>
					<For each={props.team.members} keyed={(member) => member.userId}>
						{(member) => {
							const isNew = () => props.newPlayerIds?.has(member().userId);

							return (
								<div
									class={[styles.playerBadge, { [styles.playerNew]: isNew() }]}
								>
									<UserCard userId={member().userId} loadOnOpen>
										<span class="truncate">{member().username}</span>
									</UserCard>
									{isNew() ? (
										<span class={styles.playerNewBadge}>NEW</span>
									) : null}
								</div>
							);
						}}
					</For>
				</div>
			</div>
		</>
	);
}

/** The organizer's order with teams that left dropped and teams that registered since slotted in where the server places them. */
function reconcileTeamOrder(localOrder: number[], orderInDb: number[]) {
	const result = localOrder.filter((id) => orderInDb.includes(id));
	for (const [indexInDb, id] of orderInDb.entries()) {
		if (result.includes(id)) continue;
		result.splice(Math.min(indexInDb, result.length), 0, id);
	}

	return result;
}

function computeNewTeamIds(
	teams: TournamentTeamFull[],
	snapshot: SeedingSnapshot | null,
): Set<number> {
	if (!snapshot) return new Set();
	const savedTeamIds = new Set(snapshot.teams.map((t) => t.teamId));
	return new Set(teams.filter((t) => !savedTeamIds.has(t.id)).map((t) => t.id));
}

function computeNewPlayers(
	teams: TournamentTeamFull[],
	snapshot: SeedingSnapshot | null,
): Map<number, Set<number>> {
	const result = new Map<number, Set<number>>();
	if (!snapshot) return result;

	const savedTeamMap = new Map(
		snapshot.teams.map((t) => [
			t.teamId,
			new Set(t.members.map((m) => m.userId)),
		]),
	);

	for (const team of teams) {
		const savedMembers = savedTeamMap.get(team.id);
		if (!savedMembers) continue;

		const newPlayerIds = new Set(
			team.members
				.filter((m) => !savedMembers.has(m.userId))
				.map((m) => m.userId),
		);
		if (newPlayerIds.size > 0) {
			result.set(team.id, newPlayerIds);
		}
	}
	return result;
}

function computeRemovedPlayers(
	teams: TournamentTeamFull[],
	snapshot: SeedingSnapshot | null,
): Map<number, Array<{ userId: number; username: string }>> {
	const result = new Map<number, Array<{ userId: number; username: string }>>();
	if (!snapshot) return result;

	const currentTeamMap = new Map(
		teams.map((t) => [t.id, new Set(t.members.map((m) => m.userId))]),
	);

	for (const savedTeam of snapshot.teams) {
		const currentMembers = currentTeamMap.get(savedTeam.teamId);
		if (!currentMembers) continue;

		const removedMembers = savedTeam.members.filter(
			(member) => !currentMembers.has(member.userId),
		);
		if (removedMembers.length > 0) {
			result.set(savedTeam.teamId, removedMembers);
		}
	}
	return result;
}
