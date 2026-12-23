import {
	closestCenter,
	DndContext,
	DragOverlay,
	KeyboardSensor,
	PointerSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import * as React from "react";
import { useFetcher, useLoaderData, useNavigation } from "react-router";
import * as R from "remeda";
import { ActionButton } from "~/components/ActionButton";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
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
import { invariant } from "~/utils/invariant";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { ordinalToRoundedSp } from "../../mmr/mmr-utils";
import { loader } from "../loaders/to.$id.admin.seeds.server";
import { adminSeedsActionSchema } from "../tournament-admin-schemas";
import styles from "./to.$id.admin.seeds.module.css";

export { action } from "../actions/to.$id.admin.seeds.server";

export { loader };

export const handle: SendouRouteHandle = {
	i18n: ["user", "q"],
};

const AB_DIVISION_RADIO_OPTIONS = [
	{ value: "unassigned", label: "Unassigned" },
	{ value: "0", label: "A" },
	{ value: "1", label: "B" },
] as const;

export default function TournamentAdminSeedsPage() {
	const tournament = useTournament();
	const { seedingSnapshot, teams } = useLoaderData<typeof loader>();
	const navigation = useNavigation();
	const [localTeamOrder, setTeamOrder] = React.useState(teams.map((t) => t.id));
	const teamOrder = reconcileTeamOrder(
		localTeamOrder,
		teams.map((t) => t.id),
	);
	const [activeTeam, setActiveTeam] = React.useState<TournamentTeamFull | null>(
		null,
	);
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
		useSensor(TouchSensor, {
			activationConstraint: {
				delay: 200,
				tolerance: 5,
			},
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	const newTeamIds = computeNewTeamIds(teams, seedingSnapshot);
	const newPlayersByTeam = computeNewPlayers(teams, seedingSnapshot);
	const removedPlayersByTeam = computeRemovedPlayers(teams, seedingSnapshot);

	const teamsSorted = [...teams].sort(
		(a, b) => teamOrder.indexOf(a.id) - teamOrder.indexOf(b.id),
	);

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

	const noOrganizerSetSeeding = teams.every((team) => !team.seed);

	const handleSeedChange = (teamId: number, newSeed: number) => {
		if (newSeed < 1) return;

		const clampedSeed = Math.min(newSeed, teamOrder.length);
		const currentIndex = teamOrder.indexOf(teamId);
		const targetIndex = clampedSeed - 1;

		if (currentIndex === targetIndex) return;

		const newOrder = [...teamOrder];
		newOrder.splice(currentIndex, 1);
		newOrder.splice(targetIndex, 0, teamId);
		setTeamOrder(newOrder);
	};

	const sortAllBySp = () => {
		const sortedTeams = [...teams].sort((a, b) => {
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

	return (
		<div className="stack lg">
			<SeedAlert teamOrder={teamOrder} teams={teams} />
			<div>
				{noOrganizerSetSeeding ? (
					<div className="text-lighter text-xs">
						As long as you don't manually set the seeding, the teams are
						automatically sorted by their seeding points value as participating
						players change
					</div>
				) : (
					<SendouButton
						className={styles.orderButton}
						variant="minimal"
						size="small"
						type="button"
						onClick={sortAllBySp}
					>
						Sort all by SP
					</SendouButton>
				)}
			</div>
			{tournament.isMultiStartingBracket ? (
				<StartingBracketDialog
					key={teams
						.map((team) => `${team.id}-${team.startingBracketIdx ?? 0}`)
						.join()}
					teams={teams}
				/>
			) : null}
			{hasAbDivisionsStartingBracket(tournament) ? (
				<>
					<AbDivisionsDialog
						key={teams
							.map((team) => `${team.id}-${team.abDivision ?? -1}`)
							.join()}
						teams={teams}
					/>
					<AbDivisionImbalanceWarning />
				</>
			) : null}
			<ul className={styles.teamsList}>
				<li className={styles.headerRow}>
					<div />
					<div>Seed</div>
					<div />
					<div>Name</div>
					<div className="stack horizontal xxs">
						SP
						<InfoPopover tiny>
							Seeding point is a value that tracks players' head-to-head
							performances in tournaments. Ranked and unranked tournaments have
							different points.
						</InfoPopover>
					</div>
					<div>Players</div>
				</li>
				<DndContext
					id="team-seed-sorter"
					sensors={sensors}
					collisionDetection={closestCenter}
					onDragStart={(event) => {
						const newActiveTeam = teamsSorted.find(
							(t) => t.id === event.active.id,
						);
						invariant(newActiveTeam, "newActiveTeam is undefined");
						setActiveTeam(newActiveTeam);
					}}
					onDragEnd={(event) => {
						const { active, over } = event;

						if (!over) return;
						setActiveTeam(null);
						if (active.id !== over.id) {
							const oldIndex = teamOrder.indexOf(active.id as number);
							const newIndex = teamOrder.indexOf(over.id as number);

							setTeamOrder(arrayMove(teamOrder, oldIndex, newIndex));
						}
					}}
				>
					<SortableContext
						items={teamOrder}
						strategy={verticalListSortingStrategy}
					>
						{teamsSorted.map((team, i) => (
							<SeedingDraggable
								key={team.id}
								id={team.id}
								testId={`seed-team-${team.id}`}
								disabled={navigation.state !== "idle"}
								isActive={activeTeam?.id === team.id}
							>
								<RowContents
									team={team}
									seed={i + 1}
									teamSeedingSkill={{
										sp: team.avgSeedingSkillOrdinal
											? ordinalToRoundedSp(team.avgSeedingSkillOrdinal)
											: null,
										outOfOrder: isOutOfOrder(team, teamsSorted[i - 1]),
									}}
									isNewTeam={newTeamIds.has(team.id)}
									newPlayerIds={newPlayersByTeam.get(team.id)}
									removedPlayers={removedPlayersByTeam.get(team.id)}
									onSeedChange={(newSeed) => handleSeedChange(team.id, newSeed)}
								/>
							</SeedingDraggable>
						))}
					</SortableContext>

					<DragOverlay>
						{activeTeam ? (
							<li className={clsx(styles.teamCard, styles.overlay)}>
								<div className={styles.handleArea}>
									<button className={styles.dragHandle} type="button">
										☰
									</button>
								</div>
								<RowContents
									team={activeTeam}
									seed={teamOrder.indexOf(activeTeam.id) + 1}
									teamSeedingSkill={{
										sp: activeTeam.avgSeedingSkillOrdinal
											? ordinalToRoundedSp(activeTeam.avgSeedingSkillOrdinal)
											: null,
										outOfOrder: false,
									}}
									onSeedChange={() => {}}
								/>
							</li>
						) : null}
					</DragOverlay>
				</DndContext>
			</ul>
		</div>
	);
}

function SeedingDraggable({
	id,
	disabled,
	children,
	testId,
	isActive,
}: {
	id: number;
	disabled: boolean;
	children: React.ReactNode;
	testId?: string;
	isActive: boolean;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id, disabled });

	const style = {
		transform: CSS.Transform.toString(transform),
		transition,
	};

	return (
		<li
			className={clsx(styles.teamCard, {
				[styles.teamCardDragging]: isDragging,
				invisible: isActive,
			})}
			style={style}
			ref={setNodeRef}
			data-testid={testId}
			{...attributes}
		>
			<div className={styles.handleArea}>
				<button
					className={styles.dragHandle}
					{...listeners}
					disabled={disabled}
					type="button"
					data-testid={`${testId}-handle`}
				>
					☰
				</button>
			</div>
			{children}
		</li>
	);
}

function StartingBracketDialog({ teams }: { teams: TournamentTeamFull[] }) {
	const tournament = useTournament();

	const [isOpen, setIsOpen] = React.useState(false);
	const [teamStartingBrackets, setTeamStartingBrackets] = React.useState(
		teams.map((team) => ({
			tournamentTeamId: team.id,
			startingBracketIdx: team.startingBracketIdx ?? 0,
		})),
	);

	const startingBrackets = tournament.ctx.settings.bracketProgression
		.flatMap((bracket, bracketIdx) => (!bracket.sources ? [bracketIdx] : []))
		.map((bracketIdx) => tournament.bracketsMeta[bracketIdx]);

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
				isOpen={isOpen}
				onClose={() => setIsOpen(false)}
				isFullScreen
			>
				<div className="stack lg items-center">
					<div>
						{startingBrackets.map((bracket) => {
							const teamCount = teamStartingBrackets.filter(
								(t) => t.startingBracketIdx === bracket.idx,
							).length;

							return (
								<div key={bracket.id} className="stack horizontal sm text-xs">
									<span>{bracket.name}</span>
									<span>({teamCount} teams)</span>
								</div>
							);
						})}
					</div>

					<Table>
						<thead>
							<tr>
								<th>Team</th>
								<th>Starting bracket</th>
							</tr>
						</thead>

						<tbody>
							{teams.map((team) => {
								const { startingBracketIdx } = teamStartingBrackets.find(
									({ tournamentTeamId }) => tournamentTeamId === team.id,
								)!;

								return (
									<tr key={team.id}>
										<td>{team.name}</td>
										<td>
											<select
												className="w-max"
												data-testid="starting-bracket-select"
												value={startingBracketIdx}
												onChange={(e) => {
													const newBracketIdx = Number(e.target.value);
													setTeamStartingBrackets((current) =>
														current.map((t) =>
															t.tournamentTeamId === team.id
																? { ...t, startingBracketIdx: newBracketIdx }
																: t,
														),
													);
												}}
											>
												{startingBrackets.map((bracket) => (
													<option key={bracket.id} value={bracket.idx}>
														{bracket.name}
													</option>
												))}
											</select>
										</td>
									</tr>
								);
							})}
						</tbody>
					</Table>
					<ActionButton
						schema={adminSeedsActionSchema}
						action="UPDATE_STARTING_BRACKETS"
						fields={{ startingBrackets: teamStartingBrackets }}
						size="big"
						testId="set-starting-brackets-submit-button"
					>
						Save
					</ActionButton>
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

	const warnings = tournament.ctx.settings.bracketProgression
		.map((bracket, bracketIdx) => {
			if (bracket.sources || !bracket.settings?.hasAbDivisions) return null;

			const checkedInTeams = tournament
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

			const prefix = tournament.isMultiStartingBracket
				? `${bracket.name}: `
				: "";
			const reason = tooImbalanced
				? "counts can differ by at most 1 to start bracket"
				: "uneven A/B is only allowed with a single group";

			return `${prefix}${a} checked-in A teams, ${b} checked-in B teams — ${reason}.`;
		})
		.filter((warning): warning is string => warning !== null);

	if (warnings.length === 0) return null;

	return (
		<Alert variation="WARNING">
			<div
				data-testid="ab-divisions-imbalance-warning"
				className="stack xs text-xs"
			>
				{warnings.map((warning) => (
					<div key={warning}>{warning}</div>
				))}
			</div>
		</Alert>
	);
}

type AbDivisionValue = 0 | 1 | null;

function AbDivisionsDialog({ teams }: { teams: TournamentTeamFull[] }) {
	const [isOpen, setIsOpen] = React.useState(false);
	const [teamAbDivisions, setTeamAbDivisions] = React.useState<
		{ tournamentTeamId: number; abDivision: AbDivisionValue }[]
	>(
		teams.map((team) => ({
			tournamentTeamId: team.id,
			abDivision:
				team.abDivision === 0 || team.abDivision === 1 ? team.abDivision : null,
		})),
	);

	const counts = AbDivisions.countByDivision(teamAbDivisions);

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
				isOpen={isOpen}
				onClose={() => setIsOpen(false)}
				isFullScreen
			>
				<div className="stack lg items-center">
					<div className="stack horizontal sm text-xs">
						<span>A: {counts.a}</span>
						<span>B: {counts.b}</span>
						<span>Unassigned: {counts.unassigned}</span>
					</div>

					<Table>
						<thead>
							<tr>
								<th>Team</th>
								<th>Division</th>
							</tr>
						</thead>
						<tbody>
							{teams.map((team) => {
								const { abDivision } = teamAbDivisions.find(
									({ tournamentTeamId }) => tournamentTeamId === team.id,
								)!;

								return (
									<tr key={team.id}>
										<td>{team.name}</td>
										<td data-testid="ab-division-radio-group">
											<SendouChipRadioGroup>
												{AB_DIVISION_RADIO_OPTIONS.map(({ value, label }) => (
													<SendouChipRadio
														key={value}
														name={`ab-division-${team.id}`}
														value={value}
														checked={
															(abDivision === null
																? "unassigned"
																: String(abDivision)) === value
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
														{label}
													</SendouChipRadio>
												))}
											</SendouChipRadioGroup>
										</td>
									</tr>
								);
							})}
						</tbody>
					</Table>
					<ActionButton
						schema={adminSeedsActionSchema}
						action="UPDATE_AB_DIVISIONS"
						fields={{ abDivisions: teamAbDivisions }}
						size="big"
						testId="set-ab-divisions-submit-button"
					>
						Save
					</ActionButton>
				</div>
			</SendouDialog>
		</div>
	);
}

function SeedAlert({
	teamOrder,
	teams,
}: {
	teamOrder: number[];
	teams: TournamentTeamFull[];
}) {
	const fetcher = useFetcher();

	const bracketIdxById = new Map(
		teams.map((team) => [team.id, team.startingBracketIdx ?? 0]),
	);
	const serverOrder = teams.map((team) => team.id);
	const teamOrderChanged = R.unique([...bracketIdxById.values()]).some(
		(startingBracketIdx) => {
			const idsOfBracket = (ids: number[]) =>
				ids.filter(
					(id) => (bracketIdxById.get(id) ?? 0) === startingBracketIdx,
				);

			return !R.isDeepEqual(idsOfBracket(teamOrder), idsOfBracket(serverOrder));
		},
	);

	useUnsavedChangesChecker(() => fetcher.state === "idle" && teamOrderChanged);

	return (
		<div className={styles.form}>
			<Alert
				variation={teamOrderChanged ? "WARNING" : "INFO"}
				action={
					<ActionButton
						schema={adminSeedsActionSchema}
						action="UPDATE_SEEDS"
						fields={{ seeds: teamOrder }}
						fetcher={fetcher}
						isDisabled={!teamOrderChanged}
						size="small"
					>
						Save seeds
					</ActionButton>
				}
			>
				{teamOrderChanged
					? "You have unsaved changes to seeding"
					: "Drag teams to adjust their seeding"}
			</Alert>
		</div>
	);
}

function RowContents({
	team,
	seed,
	teamSeedingSkill,
	isNewTeam,
	newPlayerIds,
	removedPlayers,
	onSeedChange,
}: {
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
	const [draft, setDraft] = React.useState<string | null>(null);
	const inputValue = draft ?? String(seed ?? "");

	const handleInputBlur = () => {
		const newSeed = Number.parseInt(inputValue, 10);
		if (!Number.isNaN(newSeed) && onSeedChange) {
			onSeedChange(newSeed);
		}
		setDraft(null);
	};

	const logoUrl = team.logoUrl;

	return (
		<>
			<div className={styles.seedArea}>
				{seed !== undefined && onSeedChange ? (
					<input
						type="text"
						className={styles.seedInput}
						value={inputValue}
						onChange={(e) => setDraft(e.target.value)}
						onBlur={handleInputBlur}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.currentTarget.blur();
							}
						}}
					/>
				) : (
					<div>{seed}</div>
				)}
			</div>
			<div className={styles.logoArea}>
				{logoUrl ? <Avatar url={logoUrl} size="xxs" /> : null}
			</div>
			<div className={styles.nameArea}>
				<div className={styles.teamNameContainer}>
					<span className="truncate">{team.name}</span>
					{isNewTeam ? <span className={styles.newBadge}>NEW</span> : null}
				</div>
			</div>
			<div className={styles.spArea}>
				<div
					className={clsx(styles.spValue, {
						[styles.outOfOrder]: teamSeedingSkill.outOfOrder,
					})}
				>
					{teamSeedingSkill.sp}
				</div>
			</div>
			<div className={styles.playersArea}>
				<div className={styles.playersList}>
					{removedPlayers?.map((player) => (
						<div
							key={`removed-${player.userId}`}
							className={clsx(styles.playerBadge, styles.playerRemoved)}
						>
							<span className="truncate">{player.username}</span>
						</div>
					))}
					{team.members.map((member) => {
						const isNew = newPlayerIds?.has(member.userId);
						return (
							<div
								key={member.userId}
								className={clsx(styles.playerBadge, {
									[styles.playerNew]: isNew,
								})}
							>
								<UserCard userId={member.userId}>
									<span className="truncate">{member.username}</span>
								</UserCard>
								{isNew ? (
									<span className={styles.playerNewBadge}>NEW</span>
								) : null}
							</div>
						);
					})}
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
