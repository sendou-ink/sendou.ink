import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, createSignal, For, Repeat, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Input } from "~/components/Input";
import {
	Check,
	Download,
	LogIn,
	LogOut,
	MoreHorizontal,
	Pencil,
	Plus,
	RotateCcw,
	Search,
	Trash2,
	UserPlus,
	X,
} from "~/components/icons/lucide";
import {
	SortableTableHeader,
	type SortState,
} from "~/components/SortableTableHeader";
import { Table } from "~/components/Table";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { DroppedOutPopover } from "~/features/tournament/components/DroppedOutPopover";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { useTournament } from "~/features/tournament/tournament-context";
import * as CheckIn from "~/features/tournament-bracket/core/CheckIn";
import type {
	BracketMeta,
	Tournament,
} from "~/features/tournament-bracket/core/Tournament";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import * as lfgMutations from "~/features/tournament-lfg/api/tournament-lfg-mutations";
import { addSubForUserFormSchema } from "~/features/tournament-lfg/tournament-lfg-schemas";
import { SendouForm } from "~/form/SendouForm";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import {
	tournamentAdminRegistrationEditPage,
	tournamentAdminRegistrationPage,
	tournamentTeamPage,
	userPage,
} from "~/utils/urls";
import { queryToUserIdentifier } from "~/utils/users";
import * as mutations from "../api/tournament-admin-mutations";
import * as queries from "../api/tournament-admin-queries";
import { ExportDialog } from "../components/ExportDialog";
import { addFakeTeamsFormSchema } from "../tournament-admin-schemas";

import styles from "./to.$id.admin._teams._index.module.css";

export const route = defineFileRoute("/to/:id/admin", {
	preload: ({ params }) => void queries.tournamentAdminTeams(params.id),
});

type SortKey = "name" | "checkIn";

interface TeamMutations {
	checkIn: Mutation<Parameters<typeof mutations.checkIn>, unknown>;
	checkOut: Mutation<Parameters<typeof mutations.checkOut>, unknown>;
	deleteTeam: Mutation<Parameters<typeof mutations.deleteTeam>, unknown>;
	dropTeamOut: Mutation<Parameters<typeof mutations.dropTeamOut>, unknown>;
	undoDropTeamOut: Mutation<
		Parameters<typeof mutations.undoDropTeamOut>,
		unknown
	>;
}

export default function TournamentAdminTeamsPage(
	props: RouteProps<"/to/:id/admin">,
) {
	const tournament = useTournament();
	const data = createLiveData(queries.tournamentAdminTeams, () => [
		props.params.id,
	]);

	const [search, setSearch] = createSignal("");
	const [sort, setSort] = createSignal<SortState<SortKey>>(null);
	const [exportOpen, setExportOpen] = createSignal(false);
	// the page's, as a row unmounts once its team is unregistered
	const teamMutations: TeamMutations = {
		checkIn: useMutation(mutations.checkIn),
		checkOut: useMutation(mutations.checkOut),
		deleteTeam: useMutation(mutations.deleteTeam),
		dropTeamOut: useMutation(mutations.dropTeamOut),
		undoDropTeamOut: useMutation(mutations.undoDropTeamOut),
	};

	useLiveQueries([queries.tournamentAdminTeams.key]);
	// check-ins and registrations, after the start the room fills with bracket changes
	useEventsTopic(
		() => tournamentChannel(tournament().ctx.id),
		() => !tournament().hasStarted,
	);

	const maxRosterSize = createMemo(() =>
		Math.max(1, ...data().teams.map((team) => team.members.length)),
	);

	const sortedTeams = createMemo(() =>
		sortTeams(
			data().teams.filter((team) =>
				teamMatchesQuery({
					team,
					search: search(),
					memberDiscordIds: data().memberDiscordIds,
				}),
			),
			sort(),
		),
	);

	return (
		<div class="stack md">
			<div class={styles.toolbar}>
				<div class={styles.toolbarActions}>
					<SendouButton
						size="small"
						variant="outlined"
						icon={<Download />}
						onClick={() => setExportOpen(true)}
					>
						Export
					</SendouButton>
					{tournament().isTest && !tournament().hasStarted ? (
						<AddTeamPopover
							fakeTeamCount={
								data().teams.filter((team) =>
									team.members.every((member) => member.isFakePlayer),
								).length
							}
						/>
					) : !tournament().hasStarted ? (
						<LinkButton
							size="small"
							icon={<Plus />}
							to={tournamentAdminRegistrationPage(tournament().ctx.id)}
						>
							Add new team
						</LinkButton>
					) : null}
					{tournament().canAddNewSubPostAsOrganizer ? <AddSubButton /> : null}
				</div>
				<Input
					class={styles.searchInput}
					value={search()}
					onChange={(e) => setSearch(e.currentTarget.value)}
					aria-label="Search teams"
					placeholder="Search teams"
					type="search"
					icon={<Search aria-hidden="true" />}
				/>
			</div>

			<Table>
				<thead>
					<tr>
						<SortableTableHeader
							label="Team"
							sortKey="name"
							sort={sort()}
							onChange={setSort}
						/>
						{!tournament().ctx.isFinalized ? <th>Actions</th> : null}
						<SortableTableHeader
							label="Check-in"
							sortKey="checkIn"
							sort={sort()}
							onChange={setSort}
						/>
						<Repeat count={maxRosterSize()}>
							{(i) => <th>Player {i + 1}</th>}
						</Repeat>
					</tr>
				</thead>
				<tbody>
					<For each={sortedTeams()} keyed={(team) => team.id}>
						{(team) => (
							<TeamRow
								team={team()}
								maxRosterSize={maxRosterSize()}
								teamMutations={teamMutations}
								editPage={tournamentAdminRegistrationEditPage(
									tournament().ctx.id,
									team().id,
								)}
							/>
						)}
					</For>
					{sortedTeams().length === 0 ? (
						<tr>
							<td
								colspan={
									maxRosterSize() + (tournament().ctx.isFinalized ? 2 : 3)
								}
								class={styles.noResults}
							>
								{data().teams.length === 0
									? "No registrations yet"
									: "No registrations match your search"}
							</td>
						</tr>
					) : null}
				</tbody>
			</Table>

			<Show when={exportOpen()}>
				<ExportDialog
					teams={data().teams}
					memberDiscordIds={data().memberDiscordIds}
					close={() => setExportOpen(false)}
				/>
			</Show>
		</div>
	);
}

/** Test tournaments only: adding a real team or fake ones, and deleting the fake ones (every member a fake player). */
function AddTeamPopover(props: { fakeTeamCount: number }) {
	const tournament = useTournament();
	const [popoverOpen, setPopoverOpen] = createSignal(false);
	const [confirmingDelete, setConfirmingDelete] = createSignal(false);
	const addableCount = () => tournament().fakeTeamsAddableCount;
	const deleteFakeTeams = useMutation(mutations.deleteFakeTeams);

	return (
		<>
			<SendouPopover
				placement="bottom end"
				popoverClassName={styles.addTeamPopover}
				isOpen={popoverOpen()}
				onOpenChange={setPopoverOpen}
				trigger={
					<SendouButton size="small" icon={<Plus />}>
						Add new team
					</SendouButton>
				}
			>
				<div class="stack md">
					<LinkButton
						size="small"
						variant="outlined"
						icon={<UserPlus />}
						to={tournamentAdminRegistrationPage(tournament().ctx.id)}
					>
						Add real team
					</LinkButton>
					{addableCount() > 0 ? (
						<>
							<Divider />
							<SendouForm
								schema={addFakeTeamsFormSchema}
								mutation={mutations.addFakeTeams}
								defaultValues={{
									tournamentId: tournament().ctx.id,
									count: Math.min(
										TOURNAMENT.FAKE_TEAMS_DEFAULT_COUNT,
										addableCount(),
									),
								}}
								class={styles.fakeTeamsForm}
								submitButtonText="Add"
								submitButtonTestId="add-fake-teams-button"
								onSuccess={() => setPopoverOpen(false)}
							>
								{(form) => <form.FormField name="count" />}
							</SendouForm>
						</>
					) : null}
					{props.fakeTeamCount > 0 ? (
						<SendouButton
							size="small"
							variant="minimal-destructive"
							icon={<Trash2 />}
							onClick={() => {
								setPopoverOpen(false);
								setConfirmingDelete(true);
							}}
						>
							Delete all fake teams
						</SendouButton>
					) : null}
				</div>
			</SendouPopover>
			<FormWithConfirm
				isOpen={confirmingDelete()}
				onOpenChange={setConfirmingDelete}
				onConfirm={() => void deleteFakeTeams(tournament().ctx.id)}
				dialogHeading={`Delete all ${props.fakeTeamCount} fake teams?`}
				submitButtonText="Delete"
			/>
		</>
	);
}

function AddSubButton() {
	const tournament = useTournament();
	const [dialogOpen, setDialogOpen] = createSignal(false);

	return (
		<>
			<SendouButton
				size="small"
				variant="outlined"
				icon={<Plus />}
				onClick={() => setDialogOpen(true)}
			>
				Add sub
			</SendouButton>
			<Show when={dialogOpen()}>
				<SendouDialog
					heading="Add sub post on behalf of a user"
					onClose={() => setDialogOpen(false)}
				>
					<SendouForm
						schema={addSubForUserFormSchema}
						mutation={lfgMutations.addSubForUser}
						defaultValues={{ tournamentId: tournament().ctx.id }}
						onSuccess={() => setDialogOpen(false)}
					>
						{(form) => (
							<>
								<form.FormField name="userId" />
								<form.FormField name="message" />
							</>
						)}
					</SendouForm>
				</SendouDialog>
			</Show>
		</>
	);
}

function TeamRow(props: {
	team: TournamentTeamFull;
	maxRosterSize: number;
	editPage: string;
	teamMutations: TeamMutations;
}) {
	const tournament = useTournament();

	const members = () => sortedMembers(props.team);

	return (
		<tr data-testid="team-row" data-team-id={props.team.id}>
			<td>
				<div class="stack horizontal sm items-center">
					<Avatar
						size="xxs"
						url={props.team.logoUrl}
						identiconInput={props.team.name}
					/>
					<a
						href={tournamentTeamPage({
							tournamentId: tournament().ctx.id,
							tournamentTeamId: props.team.id,
						})}
						class={[styles.teamName, "truncate"]}
						data-testid="team-name"
					>
						{props.team.name}
					</a>
					{props.team.droppedOut ? <DroppedOutPopover /> : null}
				</div>
			</td>
			{!tournament().ctx.isFinalized ? (
				<td>
					<TeamRowMenu
						team={props.team}
						editPage={props.editPage}
						teamMutations={props.teamMutations}
					/>
				</td>
			) : null}
			<td>
				<CheckInCell team={props.team} />
			</td>
			<Repeat count={props.maxRosterSize}>
				{(i) => (
					<td>
						<Show when={members()[i]}>
							{(member) => (
								<a
									href={userPage({ ...member(), id: member().userId })}
									class={[
										"stack horizontal xxs items-center",
										{ "font-bold": member().role === "OWNER" },
									]}
								>
									{member().role === "OWNER" ? "(C) " : null}
									{member().username}
								</a>
							)}
						</Show>
					</td>
				)}
			</Repeat>
		</tr>
	);
}

function CheckInCell(props: { team: TournamentTeamFull }) {
	const tournament = useTournament();

	const scopes = () => checkInScopes(tournament(), props.team);

	return (
		<SendouPopover
			placement="bottom start"
			trigger={
				<SendouButton
					variant="minimal"
					class={styles.checkInTrigger}
					aria-label="Check-in status"
				>
					<For each={scopes()} keyed={(scope) => scope.label}>
						{(scope) => (
							<Show
								when={scope().checkedIn}
								fallback={
									<X
										class={styles.checkInCross}
										aria-label={`${scope().label}: not checked in`}
									/>
								}
							>
								<Check
									class={styles.checkInMark}
									aria-label={`${scope().label}: checked in`}
								/>
							</Show>
						)}
					</For>
				</SendouButton>
			}
		>
			<ul class={styles.checkInScopes}>
				<For each={scopes()} keyed={(scope) => scope.label}>
					{(scope) => (
						<li class={styles.checkInScope}>
							{scope().checkedIn ? (
								<Check class={styles.checkInMark} aria-hidden="true" />
							) : (
								<X class={styles.checkInCross} aria-hidden="true" />
							)}
							<span class={styles.checkInScopeLabel}>{scope().label}</span>
							<span class={styles.checkInScopeStatus}>
								{scope().checkedIn ? "Checked in" : "Not checked in"}
							</span>
						</li>
					)}
				</For>
			</ul>
		</SendouPopover>
	);
}

function TeamRowMenu(props: {
	team: TournamentTeamFull;
	editPage: string;
	teamMutations: TeamMutations;
}) {
	const tournament = useTournament();
	const [confirming, setConfirming] = createSignal<
		"CHECK_OUT" | "DELETE_TEAM" | "DROP_TEAM_OUT" | null
	>(null);

	const { checkIn, checkOut, deleteTeam, dropTeamOut, undoDropTeamOut } =
		props.teamMutations;
	const teamRef = () => ({
		tournamentId: tournament().ctx.id,
		teamId: props.team.id,
	});

	const checkInOpen = () => tournament().regularCheckInStartInThePast;
	const checkedIn = () => isTournamentCheckedIn(props.team);
	const startingBracketStarted = () =>
		!tournament().bracketsMeta[
			tournament().startingBracketIdxOfTeam(props.team)
		].preview;
	const bracketsRequiringCheckIn = () =>
		checkInBracketsForTeam(tournament(), props.team).filter(
			(bracket) => bracket.preview,
		);
	const eventLabelSuffix = () =>
		tournament().bracketsMeta.some(isCheckInBracket) ? " (event)" : "";

	return (
		<div class="stack horizontal xs items-center">
			<LinkButton
				size="miniscule"
				icon={<Pencil />}
				to={props.editPage}
				aria-label="Edit registration"
			/>
			<SendouMenu
				trigger={
					<SendouButton
						size="miniscule"
						variant="outlined"
						icon={<MoreHorizontal />}
						aria-label="Actions"
					/>
				}
			>
				{checkInOpen() && checkedIn() && !startingBracketStarted() ? (
					<SendouMenuItem
						icon={<LogOut />}
						onAction={() =>
							tournament().hasStarted
								? setConfirming("CHECK_OUT")
								: void checkOut({ ...teamRef(), bracketIdx: 0 })
						}
					>
						{`Check out${eventLabelSuffix()}`}
					</SendouMenuItem>
				) : null}
				{checkInOpen() && !checkedIn() && !tournament().hasStarted ? (
					<SendouMenuItem
						icon={<LogIn />}
						onAction={() => void checkIn({ ...teamRef(), bracketIdx: 0 })}
					>
						{`Check in${eventLabelSuffix()}`}
					</SendouMenuItem>
				) : null}
				{props.team.checkIns.length > 0 ? (
					<For
						each={bracketsRequiringCheckIn()}
						keyed={(bracket) => bracket.idx}
					>
						{(bracket) => {
							const bracketCheckedIn = () =>
								CheckIn.isCheckedInToBrackets(
									props.team.checkIns,
									CheckIn.sharedBracketIdxs(
										bracket().idx,
										tournament().ctx.settings.bracketProgression,
									),
								);

							return (
								<Show
									when={bracketCheckedIn()}
									fallback={
										<SendouMenuItem
											icon={<LogIn />}
											onAction={() =>
												void checkIn({
													...teamRef(),
													bracketIdx: bracket().idx,
												})
											}
										>
											{`Check in (${bracket().name})`}
										</SendouMenuItem>
									}
								>
									<SendouMenuItem
										icon={<LogOut />}
										onAction={() =>
											void checkOut({
												...teamRef(),
												bracketIdx: bracket().idx,
											})
										}
									>
										{`Check out (${bracket().name})`}
									</SendouMenuItem>
								</Show>
							);
						}}
					</For>
				) : null}
				{tournament().hasStarted ? (
					props.team.droppedOut ? (
						<SendouMenuItem
							icon={<RotateCcw />}
							onAction={() => void undoDropTeamOut(teamRef())}
						>
							Undo drop out
						</SendouMenuItem>
					) : startingBracketStarted() ? (
						<SendouMenuItem
							icon={<LogOut />}
							isDestructive
							onAction={() => setConfirming("DROP_TEAM_OUT")}
						>
							Drop out
						</SendouMenuItem>
					) : null
				) : (
					<SendouMenuItem
						icon={<Trash2 />}
						isDestructive
						onAction={() => setConfirming("DELETE_TEAM")}
					>
						Unregister
					</SendouMenuItem>
				)}
			</SendouMenu>
			<FormWithConfirm
				isOpen={confirming() === "CHECK_OUT"}
				onOpenChange={(isOpen) => {
					if (!isOpen) setConfirming(null);
				}}
				onConfirm={() => void checkOut({ ...teamRef(), bracketIdx: 0 })}
				dialogHeading={`Check out "${props.team.name}"? The tournament has started so they can't be checked back in.`}
				submitButtonText="Check out"
			/>
			<FormWithConfirm
				isOpen={confirming() === "DELETE_TEAM"}
				onOpenChange={(isOpen) => {
					if (!isOpen) setConfirming(null);
				}}
				onConfirm={() => void deleteTeam(teamRef())}
				dialogHeading={`Unregister "${props.team.name}" and delete its registration info?`}
				submitButtonText="Unregister"
			/>
			<FormWithConfirm
				isOpen={confirming() === "DROP_TEAM_OUT"}
				onOpenChange={(isOpen) => {
					if (!isOpen) setConfirming(null);
				}}
				onConfirm={() => void dropTeamOut(teamRef())}
				dialogHeading={`Drop "${props.team.name}" out of the tournament?`}
				submitButtonText="Drop out"
			/>
		</div>
	);
}

function sortedMembers(team: TournamentTeamFull) {
	return team.members.toSorted((a, b) => {
		if (a.role === "OWNER" && b.role !== "OWNER") return -1;
		if (b.role === "OWNER" && a.role !== "OWNER") return 1;
		return Temporal.Instant.compare(a.createdAt, b.createdAt);
	});
}

function isTournamentCheckedIn(team: TournamentTeamFull) {
	const tournamentLevel = team.checkIns.filter(
		(checkIn) => checkIn.bracketIdx === null,
	);
	return (
		tournamentLevel.some((checkIn) => !checkIn.isCheckOut) &&
		!tournamentLevel.some((checkIn) => checkIn.isCheckOut)
	);
}

/** Does this bracket have its own opt-in check-in (besides the event check-in)? */
function isCheckInBracket(bracket: BracketMeta) {
	return bracket.requiresCheckIn;
}

function isTeamInBracket(bracket: BracketMeta, teamId: number) {
	return Boolean(
		bracket.previewSeeding?.includes(teamId) ||
			bracket.teamsPendingCheckIn?.includes(teamId),
	);
}

function checkInBracketsForTeam(
	tournament: Tournament,
	team: TournamentTeamFull,
) {
	return tournament.bracketsMeta.filter(
		(bracket) => isCheckInBracket(bracket) && isTeamInBracket(bracket, team.id),
	);
}

function checkInScopes(tournament: Tournament, team: TournamentTeamFull) {
	return [
		{ label: "Event", checkedIn: isTournamentCheckedIn(team) },
		...checkInBracketsForTeam(tournament, team).map((bracket) => ({
			label: bracket.name,
			checkedIn: CheckIn.isCheckedInToBrackets(
				team.checkIns,
				CheckIn.sharedBracketIdxs(
					bracket.idx,
					tournament.ctx.settings.bracketProgression,
				),
			),
		})),
	];
}

function activeCheckInLabels(
	team: TournamentTeamFull,
	labelFor: (bracketIdx: number | null) => string,
) {
	const byBracket = new Map<number | null, { in: boolean; out: boolean }>();
	for (const checkIn of team.checkIns) {
		const entry = byBracket.get(checkIn.bracketIdx) ?? {
			in: false,
			out: false,
		};
		if (checkIn.isCheckOut) {
			entry.out = true;
		} else {
			entry.in = true;
		}
		byBracket.set(checkIn.bracketIdx, entry);
	}

	const labels: string[] = [];
	for (const [bracketIdx, entry] of byBracket) {
		if (entry.in && !entry.out) {
			labels.push(labelFor(bracketIdx));
		}
	}
	return labels;
}

function activeCheckInCount(team: TournamentTeamFull) {
	return activeCheckInLabels(team, () => "").length;
}

function teamMatchesQuery({
	team,
	search,
	memberDiscordIds,
}: {
	team: TournamentTeamFull;
	search: string;
	memberDiscordIds: Record<number, string>;
}) {
	const query = search.trim();
	if (!query) return true;

	const lowerQuery = query.toLowerCase();
	if (team.name.toLowerCase().includes(lowerQuery)) return true;
	if (
		team.members.some((member) =>
			member.username.toLowerCase().includes(lowerQuery),
		)
	) {
		return true;
	}

	const identifier = queryToUserIdentifier(query);
	if (identifier) {
		return team.members.some((member) => {
			if ("id" in identifier) return member.userId === identifier.id;
			if ("discordId" in identifier) {
				return memberDiscordIds[member.userId] === identifier.discordId;
			}
			return (
				member.customUrl?.toLowerCase() === identifier.customUrl.toLowerCase()
			);
		});
	}

	return false;
}

function sortTeams(teams: TournamentTeamFull[], sort: SortState<SortKey>) {
	const bySeed = teams.toSorted((a, b) => {
		const aSeed = a.seed ?? Number.POSITIVE_INFINITY;
		const bSeed = b.seed ?? Number.POSITIVE_INFINITY;
		if (aSeed !== bSeed) return aSeed - bSeed;
		return Temporal.Instant.compare(a.createdAt, b.createdAt);
	});

	if (!sort) return bySeed;

	const sorted = bySeed.toSorted((a, b) =>
		sort.key === "name"
			? a.name.localeCompare(b.name)
			: activeCheckInCount(a) - activeCheckInCount(b),
	);

	return sort.dir === "asc" ? sorted : sorted.reverse();
}
