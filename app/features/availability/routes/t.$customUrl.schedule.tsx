import { tz } from "@date-fns/tz";
import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { isSameDay } from "date-fns";
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import type * as v from "valibot";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	CalendarClock,
	Flag,
	Flame,
	Pencil,
	Plus,
	Table,
	Trash,
} from "~/components/icons/lucide";
import { UserLink } from "~/components/UserLink";
import type { TeamData } from "~/features/team/api/team-queries";
import { TeamGoBackButton } from "~/features/team/components/TeamGoBackButton";
import { useTeamData } from "~/features/team/team-hooks";
import { getMemberRoleType } from "~/features/team/team-utils";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { EVENTS_PAGE } from "~/utils/urls";
import * as mutations from "../api/schedule-mutations";
import type { TeamScheduleData } from "../api/schedule-queries";
import * as queries from "../api/schedule-queries";
import {
	addTeamEventSchema,
	editTeamEventSchema,
} from "../availability-schemas";
import { scheduleWeekSearchParams } from "../availability-search-params";
import {
	PlayableWindowsSummary,
	TierDot,
} from "../components/PlayableWindowsSummary";
import { ScheduleDayCell } from "../components/ScheduleDayCell";
import { ScheduleHeatmap } from "../components/ScheduleHeatmap";
import { WeekToggle } from "../components/WeekToggle";
import styles from "./t.$customUrl.schedule.module.css";

export const route = defineFileRoute("/t/:customUrl/schedule", {
	preload: ({ params }) => void queries.teamSchedule(params.customUrl),
});

export const handle: SendouRouteHandle = {
	i18n: ["schedule"],
};

type WeekData = NonNullable<TeamScheduleData["weeks"]>[number];
type TeamEventData = WeekData["teamEvents"][number];
type TeamEventDuration = v.InferOutput<typeof editTeamEventSchema>["duration"];
type MemberWeekRow = WeekData["members"][number];
type TeamMember = TeamData["team"]["members"][number];

export default function TeamSchedulePage(
	props: RouteProps<"/t/:customUrl/schedule">,
) {
	const { t } = useTranslation(["schedule"]);
	const data = createMemo(() => queries.teamSchedule(props.params.customUrl));

	return (
		<div class="stack md">
			<TeamGoBackButton />
			<Show
				when={data().weeks}
				fallback={
					<div data-testid="schedule-hidden">
						<Alert variation="INFO">{t("schedule:team.hidden")}</Alert>
					</div>
				}
			>
				{(weeks) => <ScheduleWeeks weeks={weeks()} />}
			</Show>
		</div>
	);
}

function ScheduleWeeks(props: { weeks: Array<WeekData> }) {
	const { t } = useTranslation(["schedule"]);
	const members = useTeamMembers();
	const [params, setParams] = useSearchParamsTyped(scheduleWeekSearchParams);
	const { formatter: headingFormatter } = useDateTimeFormat({
		month: "short",
		day: "numeric",
	});

	const shownWeek = () =>
		params().week === "next" ? props.weeks[1] : props.weeks[0];

	return (
		<div class="stack md">
			<div class={styles.header}>
				<h2 class={styles.heading}>
					{t("schedule:team.weekHeading", { week: shownWeek().weekNumber })} ·{" "}
					{headingFormatter().formatRange(
						shownWeek().days[0].noonAt,
						shownWeek().days[6].noonAt,
					)}
				</h2>
				<div class={styles.headerActions}>
					<LinkButton
						to={scheduleWeekSearchParams.href(EVENTS_PAGE, {
							week: params().week,
						})}
						variant="minimal"
						size="miniscule"
						icon={<CalendarClock />}
						testId="edit-availability-link"
					>
						{t("schedule:team.editAvailability")}
					</LinkButton>
					<WeekToggle
						name="schedule-week"
						value={params().week}
						onChange={(value) => setParams({ week: value })}
					/>
				</div>
			</div>
			<TeamEvents week={shownWeek()} />
			<SendouTabs
				selectedKey={params().view}
				onSelectionChange={(key) =>
					setParams({ view: key === "grid" ? "grid" : "heatmap" })
				}
			>
				<SendouTabList>
					<SendouTab id="heatmap" icon={<Flame />}>
						{t("schedule:team.viewHeatmap")}
					</SendouTab>
					<SendouTab id="grid" icon={<Table />}>
						{t("schedule:team.viewGrid")}
					</SendouTab>
				</SendouTabList>
				<SendouTabPanel id="heatmap">
					<ScheduleHeatmap week={shownWeek()} members={members()} />
				</SendouTabPanel>
				<SendouTabPanel id="grid">
					<div class="stack md">
						<ScheduleGrid week={shownWeek()} />
						<PlayableWindowsSummary
							windows={shownWeek().windows}
							minPlayers={shownWeek().minPlayers}
						/>
					</div>
				</SendouTabPanel>
			</SendouTabs>
			<WeekNotes week={shownWeek()} />
		</div>
	);
}

function ScheduleGrid(props: { week: WeekData }) {
	const { t } = useTranslation(["team"]);
	const members = useTeamMembers();
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
	});

	const rows = () =>
		props.week.members.flatMap((row) => {
			const member = members().find((candidate) => candidate.id === row.userId);

			return member ? [{ ...row, member }] : [];
		});
	const playerRows = () =>
		rows().filter(({ member }) => getMemberRoleType(member) !== "OTHER");
	const otherRows = () =>
		rows().filter(({ member }) => getMemberRoleType(member) === "OTHER");

	const renderRow = (row: () => MemberWeekRow & { member: TeamMember }) => (
		<tr data-testid={`schedule-row-${row().userId}`}>
			<th scope="row" class={styles.memberCell}>
				<UserLink user={row().member} class={styles.memberLink} />
			</th>
			<For each={row().days} keyed={false}>
				{(day, dayIndex) => (
					<ScheduleCell row={row()} day={day()} dayIndex={dayIndex} />
				)}
			</For>
		</tr>
	);

	return (
		<div class={styles.gridScroll}>
			<table class={styles.grid} data-testid="schedule-grid">
				<thead>
					<tr>
						<td />
						<For each={props.week.days} keyed={(day) => day.date}>
							{(day, dayIndex) => (
								<th scope="col" class={styles.dayHeader}>
									{day().windowTier ? (
										<TierDot
											full={day().windowTier === "FULL"}
											class={styles.dayDot}
											testId={`schedule-day-dot-${dayIndex()}`}
										/>
									) : null}
									{dayFormatter().format(day().noonAt)}
								</th>
							)}
						</For>
					</tr>
				</thead>
				<tbody>
					<For each={playerRows()} keyed={(row) => row.userId}>
						{(row) => renderRow(row)}
					</For>
					{otherRows().length > 0 ? (
						<tr>
							<th scope="colgroup" colspan={8}>
								{t("team:roster.sections.other")}
							</th>
						</tr>
					) : null}
					<For each={otherRows()} keyed={(row) => row.userId}>
						{(row) => renderRow(row)}
					</For>
				</tbody>
			</table>
		</div>
	);
}

function ScheduleCell(props: {
	row: MemberWeekRow;
	day: MemberWeekRow["days"][number];
	dayIndex: number;
}) {
	const note = () =>
		props.row.notes.find((candidate) => candidate.dayIndex === props.dayIndex);

	return (
		<td data-testid={`schedule-cell-${props.row.userId}-${props.dayIndex}`}>
			<ScheduleDayCell
				reported={props.row.reported}
				ranges={props.day.reportedRanges}
				busy={props.day.busy}
				note={note()?.text}
			/>
		</td>
	);
}

function WeekNotes(props: { week: WeekData }) {
	const members = useTeamMembers();
	const { formatter: dayFormatter } = useDateTimeFormat({ weekday: "short" });

	const notes = () =>
		R.sortBy(
			props.week.members.flatMap((row) =>
				row.notes.map((note) => ({ ...note, userId: row.userId })),
			),
			(note) => note.dayIndex,
		);

	return (
		<Show when={notes().length > 0}>
			<ul class={styles.notes}>
				<For each={notes()} keyed={(note) => `${note.userId}-${note.dayIndex}`}>
					{(note) => (
						<li class={styles.note} data-testid="schedule-note">
							<Flag size={12} aria-hidden="true" class={styles.noteFlag} />
							<span class={styles.noteDay}>
								{dayFormatter().format(props.week.days[note().dayIndex].noonAt)}
							</span>
							<span class={styles.noteAuthor}>
								{
									members().find((member) => member.id === note().userId)
										?.username
								}
							</span>
							{note().text}
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}

function TeamEvents(props: { week: WeekData }) {
	const { t } = useTranslation(["schedule"]);
	const team = useTeam();
	const members = useTeamMembers();
	const canEdit = useHasPermission(team, "EDIT");
	const [addDialogOpen, setAddDialogOpen] = createSignal(false);
	const [editedEvent, setEditedEvent] = createSignal<TeamEventData | null>(
		null,
	);
	const deleteTeamEvent = useMutation(mutations.deleteTeamEvent);
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
	});
	const { formatter: timeFormatter, timeZone } = useDateTimeFormat({
		hour: "numeric",
		minute: "2-digit",
	});

	const participantNames = (event: TeamEventData) =>
		event.participants
			.map(
				(participant) =>
					members().find((member) => member.id === participant.userId)
						?.username,
			)
			.filter(R.isDefined)
			.join(", ");

	// an event that already started can no longer pass the form's start time validation
	const canEditEvent = (event: TeamEventData) =>
		canEdit() && databaseTimestampToDate(event.startsAt) > new Date();

	const eventTimeText = (event: TeamEventData) => {
		const zone = timeZone();
		const startsAt = databaseTimestampToDate(event.startsAt);
		const endsAt = databaseTimestampToDate(event.endsAt);

		return isSameDay(startsAt, endsAt, { in: zone ? tz(zone) : undefined })
			? timeFormatter().formatRange(startsAt, endsAt)
			: `${timeFormatter().format(startsAt)} – ${timeFormatter().format(endsAt)}`;
	};

	return (
		<Show when={props.week.teamEvents.length > 0 || canEdit()}>
			<div class={styles.events} data-testid="schedule-events">
				<div class={styles.eventsHeader}>
					<h3 class={styles.eventsHeading}>{t("schedule:events.title")}</h3>
					{canEdit() ? (
						<SendouButton
							size="small"
							variant="outlined"
							icon={<Plus />}
							onClick={() => setAddDialogOpen(true)}
							data-testid="add-team-event-button"
						>
							{t("schedule:events.add")}
						</SendouButton>
					) : null}
				</div>
				{props.week.teamEvents.length === 0 ? (
					<div class="text-lighter text-xs">{t("schedule:events.none")}</div>
				) : (
					<ul class={styles.eventsList}>
						<For each={props.week.teamEvents} keyed={(event) => event.id}>
							{(event) => (
								<li class={styles.event} data-testid="schedule-team-event">
									<span class={styles.eventDay}>
										{dayFormatter().format(
											databaseTimestampToDate(event().startsAt),
										)}
									</span>
									<span class={styles.eventTime}>{eventTimeText(event())}</span>
									<span class="truncate">{event().name}</span>
									{event().participants.length > 0 ? (
										<span class="truncate text-lighter text-xs">
											{participantNames(event())}
										</span>
									) : null}
									{canEditEvent(event()) ? (
										<SendouButton
											variant="minimal"
											size="miniscule"
											shape="square"
											icon={<Pencil />}
											onClick={() => setEditedEvent(event())}
											aria-label={t("schedule:events.edit")}
											data-testid={`edit-team-event-${event().id}`}
										/>
									) : null}
									{canEdit() ? (
										<FormWithConfirm
											dialogHeading={t("schedule:events.deleteConfirm", {
												name: event().name,
											})}
											onConfirm={() =>
												void deleteTeamEvent({
													customUrl: team().customUrl,
													eventId: event().id,
												})
											}
										>
											<SendouButton
												variant="minimal-destructive"
												size="miniscule"
												shape="square"
												icon={<Trash />}
												aria-label={t("schedule:events.delete")}
												testId={`delete-team-event-${event().id}`}
											/>
										</FormWithConfirm>
									) : null}
								</li>
							)}
						</For>
					</ul>
				)}
				{addDialogOpen() ? (
					<AddTeamEventDialog close={() => setAddDialogOpen(false)} />
				) : null}
				<Show when={editedEvent()} keyed>
					{(event) => (
						<EditTeamEventDialog
							event={event}
							close={() => setEditedEvent(null)}
						/>
					)}
				</Show>
			</div>
		</Show>
	);
}

function AddTeamEventDialog(props: { close: () => void }) {
	const { t } = useTranslation(["schedule"]);
	const team = useTeam();

	return (
		<SendouDialog
			heading={t("schedule:events.addDialogTitle")}
			onClose={props.close}
		>
			<SendouForm
				schema={addTeamEventSchema}
				mutation={mutations.addTeamEvent}
				defaultValues={{ customUrl: team().customUrl }}
				onSuccess={props.close}
			>
				<TeamEventFormFields />
			</SendouForm>
		</SendouDialog>
	);
}

function EditTeamEventDialog(props: {
	event: TeamEventData;
	close: () => void;
}) {
	const { t } = useTranslation(["schedule"]);
	const team = useTeam();

	return (
		<SendouDialog
			heading={t("schedule:events.editDialogTitle")}
			onClose={props.close}
		>
			<SendouForm
				schema={editTeamEventSchema}
				mutation={mutations.editTeamEvent}
				onSuccess={props.close}
				defaultValues={{
					customUrl: team().customUrl,
					eventId: props.event.id,
					name: props.event.name,
					startsAt: databaseTimestampToDate(props.event.startsAt),
					duration: String(
						(props.event.endsAt - props.event.startsAt) / 60,
					) as TeamEventDuration,
					participants:
						props.event.participants.length > 0 ? "SELECTED" : "ALL",
					participantUserIds: props.event.participants.map((participant) =>
						String(participant.userId),
					),
				}}
			>
				<TeamEventFormFields />
			</SendouForm>
		</SendouDialog>
	);
}

function TeamEventFormFields() {
	const { t } = useTranslation(["schedule"]);

	return (
		<>
			<FormField name="name" />
			<FormField name="startsAt" />
			<FormField name="duration" />
			<FormField name="participants" />
			<ParticipantUserIdsFormField />
			<FormMessage type="info">
				{t("schedule:events.membersWillSee")}
			</FormMessage>
		</>
	);
}

function ParticipantUserIdsFormField() {
	const { values } = useFormFieldContext();
	const members = useTeamMembers();

	return (
		<Show when={values().participants === "SELECTED"}>
			<FormField
				name="participantUserIds"
				options={members().map((member) => ({
					value: String(member.id),
					label: () => member.username,
				}))}
			/>
		</Show>
	);
}

function useTeam() {
	const data = useTeamData();

	return () => data().team;
}

function useTeamMembers() {
	const team = useTeam();

	return () => team().members;
}
