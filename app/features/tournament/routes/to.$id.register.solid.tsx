// twin-of: to.$id.register.tsx@0183c9be6650
import { useLocation } from "@solidjs/router";
import * as R from "remeda";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { InviteLinkInput } from "~/components/InviteLinkInput";
import { Check, UserRound, UsersRound, X } from "~/components/icons/lucide";
import { containerClassName } from "~/components/Main";
import { SubmitButton } from "~/components/SubmitButton";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import {
	AvailabilityMemberRow,
	AvailabilityMemberRows,
	type AvailabilityPanelEntry,
	AvailabilityRowDetail,
	type AvailabilityRowStatus,
	AvailabilityStatusDots,
	AvailabilitySummary,
	AvailabilityWindowText,
	availabilityRowStatus,
	RegistrationAvailabilityPanel,
} from "~/features/availability/components/RegistrationAvailabilityPanel";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import type {
	MemberRole,
	MemberRoleType,
} from "~/features/team/team-constants";
import { getMemberRoleType } from "~/features/team/team-utils";
import {
	type CounterPickMapPool,
	CounterPickMapPoolPicker,
	MapPoolValidationStatusMessage,
	useCounterPickMapPoolValidationStatus,
} from "~/features/tournament/components/CounterPickMapPoolPicker";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentJoinPage } from "~/features/tournament/tournament-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentTeamChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { LUTI_ORGANIZATION_ID } from "~/features/tournament-organization/tournament-organization-constants";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useFetcher } from "~/glue/fetcher";
import { useLoaderData } from "~/glue/matches";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useVenueTimeFormat } from "~/hooks/intl/useVenueTimeFormat";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	LOG_IN_URL,
	SENDOU_INK_BASE_URL,
	userEditProfilePage,
} from "~/utils/urls";
import type { TournamentRegisterPageLoader } from "../loaders/to.$id.register.server";
import {
	type RegisterTeamFormValues,
	registerTeamFormSchema,
} from "../tournament-register-schemas";
import {
	addPlayerSchema,
	addTeamPlayersSchema,
	checkInSchema,
	updateMapPoolSchema,
} from "../tournament-schemas";
import styles from "./to.$id.register.module.css";

const QUICK_ADD_STATUS_ORDER: Record<AvailabilityRowStatus, number> = {
	available: 0,
	partial: 1,
	unknown: 2,
	hidden: 3,
	busy: 4,
	unavailable: 5,
};

interface QuickAddPlayer {
	id: number;
	username: string;
	teamId: number | null;
	role: MemberRole | null;
	roleType: MemberRoleType | null;
}

type RegisterPageData = ReturnType<
	typeof useLoaderData<TournamentRegisterPageLoader>
>;

export const handle: SendouRouteHandle = {
	i18n: ["schedule"],
};

export default function TournamentRegisterPage() {
	const user = useUser();
	const tournament = useTournament();
	const { t } = useTranslation(["tournament"]);

	const teamMemberOf = () => tournament().teamMemberOfByUser(user());
	const teamOwned = () => tournament().ownedTeamByUser(user());

	// own team's room only, refetching this page for every team's changes would be costly
	useTopicRevalidation(
		() => {
			const team = teamMemberOf();
			return team
				? tournamentTeamChannel({
						tournamentId: tournament().ctx.id,
						teamId: team.id,
					})
				: "";
		},
		() => Boolean(teamMemberOf()) && !tournament().hasStarted,
	);
	const isRegularMemberOfATeam = () => teamMemberOf() && !teamOwned();
	const registrationClosedForNonParticipant = () =>
		!tournament().registrationOpen && !teamMemberOf();

	const showAddIGNAlert = () =>
		tournament().ctx.settings.requireInGameNames &&
		!teamOwned() &&
		user() &&
		!user()?.inGameName;

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<Switch fallback={<RegistrationForms />}>
				<Match when={tournament().hasStarted && teamMemberOf()}>
					<div class="stack md">
						<Alert>{t("tournament:pre.startedNoEdit")}</Alert>
						<RegistrationForms readOnly />
					</div>
				</Match>
				<Match when={isRegularMemberOfATeam()}>
					<div class="stack md">
						<Alert>{t("tournament:pre.captainOnlyEdit")}</Alert>
						<div class="stack md items-center">
							<LeaveTeamControl />
						</div>
						<RegistrationForms readOnly />
					</div>
				</Match>
				<Match when={registrationClosedForNonParticipant()}>
					<Alert>{t("tournament:pre.registrationClosed")}</Alert>
				</Match>
				<Match when={showAddIGNAlert() ? user() : undefined}>
					{(loggedInUser) => (
						<div>
							<Alert
								variation="WARNING"
								action={
									<LinkButton
										to={userEditProfilePage(loggedInUser())}
										size="small"
									>
										{t("tournament:ign.editProfile")}
									</LinkButton>
								}
							>
								{t("tournament:ign.required")}
							</Alert>
						</div>
					)}
				</Match>
			</Switch>
		</div>
	);
}

function LeaveTeamControl() {
	const { t } = useTranslation(["tournament", "common"]);
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const user = useUser();
	const tournament = useTournament();

	const teamMemberOf = () => tournament().teamMemberOfByUser(user());

	const checkedIn = () => (teamMemberOf()?.checkIns.length ?? 0) > 0;
	const organizerAdded = () =>
		Boolean(
			data?.ownTeam?.members.some(
				(member) => member.userId === user()?.id && member.isOrganizerAdded,
			),
		);
	const cannotLeave = () =>
		organizerAdded() || checkedIn() || !tournament().registrationOpen;

	return (
		<Show when={user() ? teamMemberOf() : undefined}>
			{(team) => (
				<Show
					when={!cannotLeave()}
					fallback={
						<SendouPopover
							trigger={
								<SendouButton class="small-text" variant="minimal-destructive">
									{t("tournament:pre.leave.button")}
								</SendouButton>
							}
						>
							{organizerAdded()
								? t("tournament:pre.leave.cant.organizerAdded")
								: checkedIn()
									? t("tournament:pre.leave.cant.checkedIn")
									: t("tournament:pre.leave.cant.registrationClosed")}
						</SendouPopover>
					}
				>
					<FormWithConfirm
						dialogHeading={t("tournament:pre.leave.confirm", {
							teamName: team().name,
						})}
						fields={[["_action", "LEAVE_TEAM"]]}
						submitButtonText={t("common:actions.leave")}
					>
						<SendouButton
							class="small-text"
							variant="minimal-destructive"
							type="submit"
						>
							{t("tournament:pre.leave.button")}
						</SendouButton>
					</FormWithConfirm>
				</Show>
			)}
		</Show>
	);
}

function PleaseLogIn() {
	const { t } = useTranslation(["tournament"]);

	return (
		<form class="stack items-center mt-4" action={LOG_IN_URL} method="post">
			<SendouButton size="big" type="submit">
				{t("tournament:pre.logIn")}
			</SendouButton>
		</form>
	);
}

function RegistrationForms(props: { readOnly?: boolean }) {
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const user = useUser();
	const tournament = useTournament();

	const ownTeam = () =>
		tournament().ownedTeamByUser(user()) ? (data?.ownTeam ?? null) : null;
	const ownTeamCheckedIn = () =>
		Boolean(ownTeam() && ownTeam()!.checkIns.length > 0);
	const hasFriendCodeSet = () => Boolean(user()?.friendCode);

	const showRegisterNewTeam = () => {
		if (ownTeam()) return true;
		if (!tournament().registrationOpen) return false;

		return !tournament().regularCheckInHasEnded;
	};

	return (
		<Switch>
			<Match when={props.readOnly}>
				<ReadOnlyRegistrationForms />
			</Match>
			<Match when={!user()}>
				<PleaseLogIn />
			</Match>
			<Match when={true}>
				<div class="stack lg">
					{showRegisterNewTeam() ? <FriendCode /> : null}
					{hasFriendCodeSet() ? (
						<RegistrationProgress
							checkedIn={ownTeamCheckedIn()}
							name={ownTeam()?.name}
							mapPool={data?.mapPool ?? undefined}
							members={ownTeam()?.members}
						/>
					) : null}
					{showRegisterNewTeam() && hasFriendCodeSet() ? (
						<TeamInfo
							ownTeam={ownTeam()}
							canUnregister={Boolean(
								ownTeam() &&
									!ownTeamCheckedIn() &&
									!tournament().isInvitational,
							)}
						/>
					) : null}
					{tournament().isLeague &&
					tournament().ctx.organization?.id === LUTI_ORGANIZATION_ID ? (
						<GoogleFormsLink />
					) : null}
					<Show when={hasFriendCodeSet() ? ownTeam() : null}>
						{(team) => (
							<>
								<FillRoster
									ownTeam={team()}
									ownTeamCheckedIn={ownTeamCheckedIn()}
								/>
								{tournament().teamsPrePickMaps ? (
									<Show when={tournament().ctx.id} keyed>
										{(_tournamentId) => <TeamCounterPickMapPoolPicker />}
									</Show>
								) : null}
							</>
						)}
					</Show>
				</div>
			</Match>
		</Switch>
	);
}

function ReadOnlyRegistrationForms() {
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const tournament = useTournament();

	return (
		<Show when={data?.ownTeam}>
			{(team) => {
				const checkedIn = () => team().checkIns.length > 0;

				return (
					<div class="stack lg">
						<RegistrationProgress
							checkedIn={checkedIn()}
							name={team().name}
							mapPool={team().mapPool ?? undefined}
							members={team().members}
						/>
						<TeamInfo ownTeam={team()} canUnregister={false} readOnly />
						<FillRoster
							ownTeam={team()}
							ownTeamCheckedIn={checkedIn()}
							readOnly
						/>
						{tournament().teamsPrePickMaps ? (
							<TeamCounterPickMapPoolPicker
								readOnly
								mapPool={team().mapPool ?? []}
							/>
						) : null}
					</div>
				);
			}}
		</Show>
	);
}

function RegistrationProgress(props: {
	checkedIn?: boolean;
	name?: string;
	members?: unknown[];
	mapPool?: unknown[];
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const { format: formatRegistrationCloses } = useVenueTimeFormat(
		{
			minute: "numeric",
			hour: "numeric",
			day: "numeric",
			month: "numeric",
		},
		() => tournament().venue?.timezone,
	);

	const completedIfTruthy = (condition: unknown) =>
		condition ? "completed" : "incomplete";

	const steps = () =>
		[
			{
				name: t("tournament:pre.steps.name"),
				status: completedIfTruthy(props.name),
			},
			{
				name: t("tournament:pre.steps.roster"),
				status: completedIfTruthy(
					props.members &&
						props.members.length >= tournament().minMembersPerTeam,
				),
			},
			tournament().teamsPrePickMaps
				? {
						name: t("tournament:pre.steps.pool"),
						status: completedIfTruthy(
							props.mapPool && props.mapPool.length > 0,
						),
					}
				: null,
			!tournament().isLeague
				? {
						name: t("tournament:pre.steps.check-in"),
						status: completedIfTruthy(props.checkedIn),
					}
				: null,
		].filter((step) => step !== null);

	const regClosesBeforeStart = () =>
		tournament().registrationClosesAt.getTime() !==
		tournament().ctx.startsAt.getTime();

	const registrationClosesAtString = () => {
		const registrationClosesAt = formatRegistrationCloses(
			tournament().isLeague
				? tournament().ctx.startsAt
				: tournament().registrationClosesAt,
		);
		return registrationClosesAt.venue ?? registrationClosesAt.viewer;
	};

	return (
		<div>
			<h3 class={[styles.sectionHeader, "text-center"]}>
				{t("tournament:pre.steps.header")}
			</h3>
			<section class={[styles.section, "stack md"]}>
				<div class="stack horizontal lg justify-center text-sm font-semi-bold">
					<For each={steps()} keyed={(step) => step.name}>
						{(step, i) => (
							<div class="stack sm items-center text-center">
								{step().name}
								<span class={styles.stepIcon} data-status={step().status}>
									{step().status === "completed" ? (
										<Check
											size={20}
											data-testid={`checkmark-icon-num-${i() + 1}`}
										/>
									) : (
										<X size={20} />
									)}
								</span>
							</div>
						)}
					</For>
				</div>
				{!tournament().isLeague ? (
					<CheckIn
						canCheckIn={
							steps().filter((step) => step.status === "incomplete").length ===
							1
						}
						startDate={tournament().regularCheckInStartsAt}
						endDate={tournament().regularCheckInEndsAt}
						checkedIn={props.checkedIn}
					/>
				) : null}
			</section>
			<div class={styles.sectionWarning}>
				{regClosesBeforeStart() || tournament().isLeague ? (
					<span class="text-warning">
						{t("tournament:pre.registrationClosesAt", {
							time: registrationClosesAtString(),
						})}
					</span>
				) : (
					t("tournament:pre.footer")
				)}
			</div>
		</div>
	);
}

function CheckIn(props: {
	canCheckIn: boolean;
	startDate: Date;
	endDate: Date;
	checkedIn?: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const isHydrated = useHydrated();
	const tournament = useTournament();
	const { format: formatCheckIn } = useVenueTimeFormat(
		{
			minute: "numeric",
			hour: "numeric",
			day: "2-digit",
			month: "2-digit",
		},
		() => tournament().venue?.timezone,
	);

	const now = useAutoRerender();
	const status = (): "OVER" | "OPEN" | "UPCOMING" =>
		now() > props.endDate
			? "OVER"
			: now() >= props.startDate
				? "OPEN"
				: "UPCOMING";

	const checkInRangeText = () => {
		const checkInStarts = formatCheckIn(props.startDate);
		const checkInEnds = formatCheckIn(props.endDate);

		return t("tournament:pre.checkIn.range", {
			start: checkInStarts.venue ?? checkInStarts.viewer,
			finish: checkInEnds.venue ?? checkInEnds.viewer,
		});
	};

	return (
		<Switch
			fallback={
				<ActionButton
					schema={checkInSchema}
					action="CHECK_IN"
					formClassName="stack items-center"
					size="small"
					testId="check-in-button"
				>
					{t("tournament:pre.checkIn.button")}
				</ActionButton>
			}
		>
			<Match when={status() === "UPCOMING"}>
				<div class={["text-center text-xs", { invisible: !isHydrated() }]}>
					{checkInRangeText()}
				</div>
			</Match>
			<Match when={props.checkedIn}>
				<div class="text-center text-xs">
					{t("tournament:pre.checkIn.checkedIn")}
				</div>
			</Match>
			<Match when={status() === "OVER"}>
				<div class="text-center text-xs">
					{t("tournament:pre.checkIn.over")}
				</div>
			</Match>
			<Match when={!props.canCheckIn}>
				<div class="stack items-center">
					<SendouPopover
						trigger={
							<SendouButton size="small">
								{t("tournament:pre.checkIn.button")}
							</SendouButton>
						}
					>
						{t("tournament:pre.checkIn.cant")}
					</SendouPopover>
				</div>
			</Match>
		</Switch>
	);
}

function TeamInfo(props: {
	ownTeam?: TournamentTeamFull | null;
	canUnregister: boolean;
	readOnly?: boolean;
}) {
	const { t } = useTranslation(["tournament", "common"]);
	const tournament = useTournament();
	const readOnly = () => props.readOnly ?? false;

	const defaultValues = (): Partial<RegisterTeamFormValues> => {
		const ownTeam = props.ownTeam;

		return {
			teamId: readOnly()
				? null
				: ownTeam?.team
					? String(ownTeam.team.id)
					: null,
			pickUpName: readOnly()
				? (ownTeam?.name ?? "")
				: ownTeam?.team
					? null
					: (ownTeam?.name ?? ""),
			logo:
				!ownTeam?.team &&
				ownTeam?.pickupAvatarUrl &&
				typeof ownTeam?.avatarImgId === "number"
					? {
							type: "EXISTING",
							imgId: ownTeam.avatarImgId,
							url: ownTeam.pickupAvatarUrl,
						}
					: null,
			prefersNotToHost: Boolean(ownTeam?.prefersNotToHost),
		};
	};

	return (
		<div>
			<div class="stack horizontal justify-between">
				<h3 class={styles.sectionHeader}>
					1. {t("tournament:pre.info.header")}
				</h3>
				{props.canUnregister &&
				tournament().isLeague &&
				!tournament().registrationOpen ? (
					<SendouPopover
						trigger={
							<SendouButton
								size="small"
								variant="minimal-destructive"
								class="small-text"
							>
								{t("tournament:pre.info.unregister")}
							</SendouButton>
						}
					>
						{t("tournament:pre.info.unregister.league")}
					</SendouPopover>
				) : props.canUnregister ? (
					<FormWithConfirm
						dialogHeading={t("tournament:pre.info.unregister.confirm")}
						submitButtonText={t("tournament:pre.info.unregister")}
						fields={[["_action", "UNREGISTER"]]}
					>
						<SendouButton
							class="small-text"
							variant="minimal-destructive"
							size="small"
						>
							{t("tournament:pre.info.unregister")}
						</SendouButton>
					</FormWithConfirm>
				) : null}
			</div>
			<section class={styles.section}>
				<SendouForm
					schema={registerTeamFormSchema}
					defaultValues={defaultValues()}
					class={`stack md ${styles.sectionForm}`}
					submitButtonText={t("common:actions.save")}
					submitButtonTestId="save-team-button"
					readOnly={readOnly()}
				>
					<RegisterTeamFields readOnly={readOnly()} />
				</SendouForm>
			</section>
		</div>
	);
}

function RegisterTeamFields(props: { readOnly?: boolean }) {
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const tournament = useTournament();
	const { values } = useFormFieldContext();

	const isLinked = () => Boolean(values().teamId);

	// once per change: the descriptions are elements, created anew on every run
	const teamOptions = createMemo(() => {
		const entryByUserId = availabilityEntryByUserId(data);

		return (data?.teams ?? []).map((team) => {
			const statuses = (
				entryByUserId
					? teamMemberStatuses({ data, teamId: team.id, entryByUserId })
					: []
			).filter((status) => status === "available" || status === "partial");

			return {
				value: String(team.id),
				label: team.name,
				description:
					statuses.length > 0 ? (
						<span class={styles.teamOptionAvailability}>
							<AvailabilityStatusDots statuses={statuses} />
							<AvailabilitySummary statuses={statuses} />
						</span>
					) : undefined,
			};
		});
	});
	const showTeamSelect = () =>
		teamOptions().length > 0 && tournament().registrationOpen;

	return (
		<Show
			when={!props.readOnly}
			fallback={
				<>
					<FormField name="pickUpName" />
					<FormField name="logo" />
					<FormField name="prefersNotToHost" />
				</>
			}
		>
			{showTeamSelect() ? (
				<FormField name="teamId" options={teamOptions()} />
			) : null}
			{!data?.ownTeam ? <SelectedTeamAvailability /> : null}
			{!isLinked() ? (
				<>
					<FormField
						name="pickUpName"
						disabled={!tournament().registrationOpen}
					/>
					<FormField name="logo" />
				</>
			) : null}
			<FormField name="prefersNotToHost" />
		</Show>
	);
}

function FriendCode() {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();

	return (
		<Show
			when={user()?.friendCode}
			fallback={
				<div class="stack items-center">
					<FriendCodePopover size="small" />
					<div class={[styles.sectionWarning, "mt-2"]}>
						{t("tournament:pre.friendCode.needed")}
					</div>
				</div>
			}
		>
			<div class="flex justify-end">
				<FriendCodePopover size="small" />
			</div>
		</Show>
	);
}

function GoogleFormsLink() {
	const { t } = useTranslation(["tournament"]);

	return (
		<div>
			<h3 class={styles.sectionHeader}>
				{t("tournament:pre.googleForm.header")}
			</h3>
			<section class={[styles.section, "stack lg items-center"]}>
				<a
					href={Config.leagueGoogleFormUrl}
					class="py-4 font-bold"
					target="_blank"
					rel="noopener noreferrer"
				>
					{t("tournament:pre.googleForm.link")}
				</a>
			</section>
			<div class={styles.sectionWarning}>
				{t("tournament:pre.googleForm.footer")}
			</div>
		</div>
	);
}

function FillRoster(props: {
	ownTeam: TournamentTeamFull;
	ownTeamCheckedIn: boolean;
	readOnly?: boolean;
}) {
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const tournament = useTournament();
	const { t } = useTranslation(["common", "tournament", "schedule"]);
	const { formatter: dateFormatter } = useDateTimeFormat({
		month: "long",
		day: "numeric",
	});
	const readOnly = () => props.readOnly ?? false;

	const inviteLink = () =>
		`${SENDOU_INK_BASE_URL}${tournamentJoinPage({
			tournamentId: tournament().ctx.id,
			inviteCode: props.ownTeam.inviteCode!,
		})}`;

	const ownTeamMembers = () => props.ownTeam.members;

	const missingMembers = () =>
		Math.max(tournament().minMembersPerTeam - ownTeamMembers().length, 0);

	const optionalMembers = () =>
		Math.max(
			tournament().maxMembersPerTeam -
				ownTeamMembers().length -
				missingMembers(),
			0,
		);

	const canRemoveMembers = () =>
		!readOnly() &&
		!tournament().isInvitational &&
		((!props.ownTeamCheckedIn && ownTeamMembers().length > 1) ||
			(props.ownTeamCheckedIn &&
				ownTeamMembers().length > tournament().minMembersPerTeam));

	const quickAddPlayers = () => {
		if (readOnly()) return [];
		return (data?.friendPlayers?.friends ?? []).filter((user) => {
			const isNotInTeam = tournament().ctx.teams.every(
				(team) => !team.memberUserIds.includes(user.id),
			);

			const hasInGameNameIfNeeded =
				!tournament().ctx.settings.requireInGameNames || user.inGameName;

			return isNotInTeam && hasInGameNameIfNeeded;
		});
	};

	const teamIsFull = () =>
		ownTeamMembers().length >= tournament().maxMembersPerTeam;
	const canAddMembers = () =>
		!teamIsFull() && tournament().registrationOpen && !readOnly();

	const entryByUserId = createMemo(() => availabilityEntryByUserId(data));
	const requireInGameNames = () => tournament().ctx.settings.requireInGameNames;

	return (
		<div>
			<div class="stack xs horizontal justify-between items-end flex-wrap">
				<h3 class={styles.sectionHeader}>
					2. {t("tournament:pre.roster.header")}
				</h3>
				<Show when={data?.availability?.window}>
					{(window) => <AvailabilityWindowText window={window()} />}
				</Show>
			</div>
			<section class={[styles.section, "stack sm"]}>
				<Show when={data?.availability?.beyondHorizon}>
					{(beyondHorizon) => (
						<div class={styles.rosterMutedNote}>
							{t("schedule:registration.beyondHorizon", {
								date: dateFormatter().format(beyondHorizon().opensAt),
							})}
						</div>
					)}
				</Show>
				<AvailabilityMemberRows divided>
					<For each={ownTeamMembers()} keyed={(member) => member.userId}>
						{(member, i) => (
							<AvailabilityMemberRow
								user={{
									id: member().userId,
									username: member().username,
									avatar: member().avatar,
								}}
								entry={entryByUserId()?.get(member().userId)}
								showAvailability={Boolean(entryByUserId())}
								primaryName={
									requireInGameNames()
										? (member().inGameName ?? member().username)
										: member().username
								}
								secondaryName={
									requireInGameNames() && member().inGameName
										? member().username
										: undefined
								}
								nameTestId={`member-num-${i() + 1}`}
								trailing={
									canRemoveMembers() && member().role !== "OWNER" ? (
										<RemoveMemberButton member={member()} />
									) : null
								}
							/>
						)}
					</For>
					<For each={Array.from({ length: missingMembers() })} keyed={false}>
						{() => (
							<li class={styles.emptySlotRow}>
								<span class={styles.emptySlotCircle}>
									<UserRound size={14} strokeWidth={3} />
								</span>
								{t("tournament:pre.roster.emptySlot")}
							</li>
						)}
					</For>
					<For each={Array.from({ length: optionalMembers() })} keyed={false}>
						{() => (
							<li class={[styles.emptySlotRow, styles.emptySlotRowOptional]}>
								<span
									class={[
										styles.emptySlotCircle,
										styles.emptySlotCircleOptional,
									]}
								>
									<UserRound size={14} strokeWidth={3} />
								</span>
								{t("tournament:pre.roster.emptySlot.optional")}
							</li>
						)}
					</For>
				</AvailabilityMemberRows>
				<Show when={entryByUserId()}>
					{(entries) => (
						<AvailabilitySummary
							statuses={ownTeamMembers().map((member) =>
								availabilityRowStatus(entries().get(member.userId)),
							)}
						/>
					)}
				</Show>
				{canAddMembers() ? (
					<div class={[styles.addMembers, "stack md"]}>
						<h4 class={styles.addMembersHeading}>
							{t("tournament:pre.roster.addMembers")}
						</h4>
						<Show
							when={
								quickAddPlayers().length > 0
									? quickAddPlayers()
											.map((player) => player.id)
											.join(",")
									: null
							}
							keyed
						>
							{(_playerIds) => (
								<QuickAddPlayers
									players={quickAddPlayers()}
									teams={data?.friendPlayers?.teams ?? []}
									spotsLeft={
										tournament().maxMembersPerTeam - ownTeamMembers().length
									}
									entryByUserId={entryByUserId()}
								/>
							)}
						</Show>
						<InviteLinkInput link={inviteLink()} />
					</div>
				) : null}
			</section>
			{tournament().ctx.settings.requireInGameNames ? (
				<div class={[styles.sectionWarning, "text-warning"]}>
					{t("tournament:pre.roster.ignWarning")}
				</div>
			) : (
				<div class={styles.sectionWarning}>
					{tournament().minMembersPerTeam <= 3
						? t("tournament:pre.roster.footer.noSubs", {
								format: `${tournament().minMembersPerTeam}v${tournament().minMembersPerTeam}`,
							})
						: t("tournament:pre.roster.footer", {
								atLeastCount: tournament().minMembersPerTeam,
								maxCount: tournament().maxMembersPerTeam,
							})}
				</div>
			)}
		</div>
	);
}

function QuickAddPlayers(props: {
	players: Array<QuickAddPlayer>;
	teams: Array<{ id: number; name: string }>;
	spotsLeft: number;
	entryByUserId: Map<number, AvailabilityPanelEntry> | null;
}) {
	const { t } = useTranslation(["tournament", "common"]);
	const fetcher = useFetcher();
	const formAction = useFormAction();

	const statusOf = (playerId: number) =>
		props.entryByUserId
			? availabilityRowStatus(props.entryByUserId.get(playerId))
			: undefined;

	const sortByAvailability = (toSort: Array<QuickAddPlayer>) =>
		props.entryByUserId
			? R.sortBy(
					toSort,
					(player) => QUICK_ADD_STATUS_ORDER[statusOf(player.id)!],
				)
			: toSort;

	const sections = createMemo(() => {
		const uniquePlayers = R.uniqueBy(props.players, (player) => player.id);

		const teamGroups = props.teams
			.map((team) => ({
				team,
				players: sortByAvailability(
					uniquePlayers.filter((player) => player.teamId === team.id),
				),
			}))
			.filter((group) => group.players.length > 0);

		const pickupPlayers = sortByAvailability(
			uniquePlayers.filter((player) => !player.teamId),
		);

		return [
			...teamGroups.map((group) => ({
				key: `team-${group.team.id}`,
				heading: group.team.name,
				players: group.players,
			})),
			...(pickupPlayers.length > 0
				? [
						{
							key: "pickup",
							heading: t("tournament:pre.roster.quickAdd.pickup"),
							players: pickupPlayers,
						},
					]
				: []),
		];
	});

	// `undefined` until the user picks: the first player of the list is preselected
	const [pickedUserId, setPickedUserId] = createSignal<
		number | null | undefined
	>(undefined);
	const selectedUserId = () => {
		const picked = pickedUserId();
		return picked === undefined
			? (sections()[0]?.players[0]?.id ?? null)
			: picked;
	};

	const addAllByTeam = () =>
		props.teams
			.map((team) => ({
				team,
				// in the loader's order so the list matches what the action adds when clamped
				playersToAdd: props.players
					.filter(
						(player) =>
							player.teamId === team.id &&
							getMemberRoleType(player) !== "OTHER",
					)
					.slice(0, props.spotsLeft),
			}))
			.filter((entry) => entry.playersToAdd.length > 0);

	return (
		<div class="stack sm">
			<form
				method="post"
				action={formAction()}
				onSubmit={(event) => {
					event.preventDefault();
					void fetcher.submit(
						new FormData(event.currentTarget, event.submitter),
						{
							method: "post",
						},
					);
				}}
			>
				<div class={styles.quickAddRow}>
					<SendouSelect
						label={t("tournament:pre.roster.quickAdd")}
						items={sections()}
						selectedKey={selectedUserId()}
						onSelectionChange={(key) => setPickedUserId(key as number | null)}
						class={styles.quickAddSelect}
						data-testid="quick-add-select"
					>
						{(section) => (
							<SendouSelectItemSection heading={section.heading}>
								<For each={section.players} keyed={(player) => player.id}>
									{(player) => (
										<SendouSelectItem
											id={player().id}
											textValue={player().username}
											data-testid={`availability-row-${player().id}`}
											data-status={statusOf(player().id)}
										>
											<Show
												when={props.entryByUserId}
												fallback={player().username}
											>
												{(entries) => (
													<span class={styles.quickAddItem}>
														<span slot="label">{player().username}</span>
														<span slot="description">
															<span class={styles.quickAddItemAvailability}>
																<AvailabilityStatusDots
																	statuses={[
																		availabilityRowStatus(
																			entries().get(player().id),
																		),
																	]}
																/>
																<AvailabilityRowDetail
																	entry={entries().get(player().id)}
																/>
															</span>
														</span>
													</span>
												)}
											</Show>
										</SendouSelectItem>
									)}
								</For>
							</SendouSelectItemSection>
						)}
					</SendouSelect>
					{selectedUserId() ? (
						<input type="hidden" name="userId" value={selectedUserId()!} />
					) : null}
					<SubmitButton
						schema={addPlayerSchema}
						_action="ADD_PLAYER"
						state={fetcher.state()}
						testId="add-player-button"
						isDisabled={!selectedUserId()}
					>
						{t("common:actions.add")}
					</SubmitButton>
				</div>
			</form>
			{addAllByTeam().length > 0 ? (
				<div class={styles.quickAddAllRow}>
					<For each={addAllByTeam()} keyed={(entry) => entry.team.id}>
						{(entry) => (
							<ActionButton
								schema={addTeamPlayersSchema}
								action="ADD_TEAM_PLAYERS"
								fields={{ teamId: entry().team.id }}
								size="small"
								variant="outlined"
								icon={<UsersRound />}
								testId={`add-team-players-button-${entry().team.id}`}
								confirm={{
									dialogHeading: t(
										"tournament:pre.roster.quickAdd.addAll.confirm",
										{ team: entry().team.name },
									),
									description: entry()
										.playersToAdd.map((player) => player.username)
										.join(", "),
									submitButtonText: t("common:actions.add"),
									submitButtonVariant: "primary",
								}}
							>
								{t("tournament:pre.roster.quickAdd.addAll", {
									team: entry().team.name,
								})}
							</ActionButton>
						)}
					</For>
				</div>
			) : null}
		</div>
	);
}

function RemoveMemberButton(props: {
	member: TournamentTeamFull["members"][number];
}) {
	const { t } = useTranslation(["tournament", "common"]);

	return (
		<FormWithConfirm
			dialogHeading={t("tournament:pre.roster.remove.confirm", {
				name: props.member.username,
			})}
			submitButtonText={t("common:actions.remove")}
			fields={[
				["_action", "DELETE_TEAM_MEMBER"],
				["userId", props.member.userId],
			]}
		>
			<SendouButton
				size="small"
				variant="minimal-destructive"
				icon={<X />}
				aria-label={t("common:actions.remove")}
				testId={`remove-member-${props.member.userId}`}
			/>
		</FormWithConfirm>
	);
}

function TeamCounterPickMapPoolPicker(props: {
	readOnly?: boolean;
	mapPool?: NonNullable<TournamentTeamFull["mapPool"]>;
}) {
	const { t } = useTranslation(["common", "game-misc", "tournament"]);
	const fetcher = useFetcher();
	const formAction = useFormAction();
	const data = useLoaderData<TournamentRegisterPageLoader>();
	// `null` until the user picks: the saved pool shows until then
	const [pickedMaps, setPickedMaps] = createSignal<CounterPickMapPool | null>(
		null,
	);
	const counterPickMaps = (): CounterPickMapPool =>
		pickedMaps() ?? props.mapPool ?? data?.mapPool ?? [];

	const validationStatus =
		useCounterPickMapPoolValidationStatus(counterPickMaps);

	return (
		<div>
			<h3 class={styles.sectionHeader}>3. {t("tournament:pre.pool.header")}</h3>
			<section class={styles.section}>
				<form
					method="post"
					action={formAction()}
					class="stack lg"
					onSubmit={(event) => {
						event.preventDefault();
						void fetcher.submit(
							new FormData(event.currentTarget, event.submitter),
							{ method: "post" },
						);
					}}
				>
					<input
						type="hidden"
						name="mapPool"
						value={JSON.stringify(counterPickMaps())}
					/>
					<CounterPickMapPoolPicker
						mapPool={counterPickMaps()}
						onChange={(mapPool) => setPickedMaps(mapPool)}
						disabled={props.readOnly}
					/>
					{props.readOnly ? null : validationStatus() === "VALID" ? (
						<SubmitButton
							schema={updateMapPoolSchema}
							_action="UPDATE_MAP_POOL"
							state={fetcher.state()}
							class="self-center mt-4"
							testId="save-map-list-button"
						>
							{t("common:actions.save")}
						</SubmitButton>
					) : (
						<MapPoolValidationStatusMessage status={validationStatus()} />
					)}
				</form>
			</section>
		</div>
	);
}

function SelectedTeamAvailability() {
	const data = useLoaderData<TournamentRegisterPageLoader>();
	const tournament = useTournament();
	const { values } = useFormFieldContext();

	const teamId = () => (values().teamId ? Number(values().teamId) : null);

	const inTournament = (userId: number) =>
		tournament().ctx.teams.some((team) => team.memberUserIds.includes(userId));

	const roster = () => {
		const entryByUserId = availabilityEntryByUserId(data);
		const isFree = (userId: number) => {
			const status = availabilityRowStatus(entryByUserId?.get(userId));
			return status === "available" || status === "partial";
		};

		// with a team selected the panel shows its full roster; as a pickup it lists everyone the viewer
		// could recruit (all their teams' members and friends) that is free during the event
		return teamId()
			? (data?.friendPlayers?.friends ?? []).filter(
					(friend) => friend.teamId === teamId(),
				)
			: R.uniqueBy(
					data?.friendPlayers?.friends ?? [],
					(friend) => friend.id,
				).filter((friend) => !inTournament(friend.id) && isFree(friend.id));
	};

	return (
		<Show when={data?.availability}>
			{(availability) => (
				<Show when={roster().length > 0 || availability().beyondHorizon}>
					<RegistrationAvailabilityPanel
						availability={availability()}
						roster={roster()}
						subCandidates={
							teamId()
								? subCandidates({
										data,
										tournament: tournament(),
										rosterUserIds: roster().map((rosterUser) => rosterUser.id),
									})
								: []
						}
					/>
				</Show>
			)}
		</Show>
	);
}

/** The `action` React Router's `<fetcher.Form>` renders without one: the page's path and the current search. */
function useFormAction() {
	const location = useLocation();

	return () => {
		const search = new URLSearchParams(location.search).toString();
		return search ? `${location.pathname}?${search}` : location.pathname;
	};
}

function availabilityEntryByUserId(data: RegisterPageData) {
	const availability = data?.availability;
	if (!availability || availability.beyondHorizon) return null;

	return new Map(availability.entries.map((entry) => [entry.userId, entry]));
}

function teamMemberStatuses({
	data,
	teamId,
	entryByUserId,
}: {
	data: RegisterPageData;
	teamId: number;
	entryByUserId: Map<number, AvailabilityPanelEntry>;
}): Array<AvailabilityRowStatus> {
	return (data?.friendPlayers?.friends ?? [])
		.filter((friend) => friend.teamId === teamId)
		.map((friend) => availabilityRowStatus(entryByUserId.get(friend.id)));
}

function subCandidates({
	data,
	tournament,
	rosterUserIds,
}: {
	data: RegisterPageData;
	tournament: Tournament;
	rosterUserIds: number[];
}) {
	const inTournament = (userId: number) =>
		tournament.ctx.teams.some((team) => team.memberUserIds.includes(userId));

	return R.uniqueBy(
		data?.friendPlayers?.friends ?? [],
		(friend) => friend.id,
	).filter(
		(friend) => !rosterUserIds.includes(friend.id) && !inTournament(friend.id),
	);
}
