import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { EmptyState } from "~/components/EmptyState";
import { EventsList } from "~/components/EventsList";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	Check,
	Clipboard,
	Link as LinkIcon,
	RefreshCcw,
} from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { SubNav, SubNavLink } from "~/components/SubNav";
import { eventsActionSchema } from "~/features/availability/availability-schemas";
import { scheduleWeekSearchParams } from "~/features/availability/availability-search-params";
import { MySchedule } from "~/features/availability/components/MySchedule";
import { useLoaderData } from "~/glue/matches";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { CALENDAR_PAGE, EVENTS_PAGE } from "~/utils/urls";
import {
	calendarEventsSearchParams,
	VIEW_FILTERS,
	type ViewFilter,
} from "../calendar-search-params";
import { eventsIcalFeed } from "../calendar-urls";
import type { EventsLoaderData } from "../loaders/events.server";
import styles from "./events.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Events",
		image: ogPageImage("calendar"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["calendar", "schedule"],
};

export default function EventsPage() {
	const { t } = useTranslation(["calendar"]);
	const data = useLoaderData<EventsLoaderData>();
	const [viewParam] = useSearchParam(calendarEventsSearchParams, "view");
	const [week] = useSearchParam(scheduleWeekSearchParams, "week");

	const defaultFilter = () =>
		VIEW_FILTERS.find((key) => data[key].length > 0) ?? "registered";
	const filter = () => viewParam() ?? defaultFilter();

	const viewLabels = (): Record<ViewFilter, string> => ({
		registered: `${t("calendar:events.view.registered")} (${data.registered.length})`,
		hosting: `${t("calendar:events.view.hosting")} (${data.hosting.length})`,
		scrims: `${t("calendar:events.view.scrims")} (${data.scrims.length})`,
		team: `${t("calendar:events.view.team")} (${data.team.length})`,
		saved: `${t("calendar:events.view.saved")} (${data.saved.length})`,
		organization: `${t("calendar:events.view.organization")} (${data.organization.length})`,
	});

	const shownEvents = () => data[filter()];

	const hasNoEventsAtAll = () =>
		VIEW_FILTERS.every((key) => data[key].length === 0);

	return (
		<Main class="stack lg">
			{/* keyed on the week and timezone so a revalidation across Monday midnight or into
			    another timezone resets the editor instead of leaving it holding the old days */}
			<Show
				when={`${data.mySchedule.timezone}-${data.mySchedule.weeks[0].weekStartsAt}`}
				keyed
			>
				{(_scheduleKey) => (
					<MySchedule data={data.mySchedule} teams={data.myTeams} />
				)}
			</Show>
			<div>
				<div class={styles.eventsListHeader}>
					<div class="stack horizontal sm items-center">
						<h2 class="text-lg mx-2">{t("calendar:events.title")}</h2>
						<CalendarFeedPopover token={data.calendarFeedToken} />
					</div>
					{hasNoEventsAtAll() ? null : (
						<SubNav secondary class={styles.subNav}>
							{VIEW_FILTERS.map((value) => (
								<SubNavLink
									to={scheduleWeekSearchParams.href(
										calendarEventsSearchParams.href(EVENTS_PAGE, {
											view: value,
										}),
										{ week: week() },
									)}
									secondary
									controlled
									active={filter() === value}
									preventScrollReset
								>
									{viewLabels()[value]}
								</SubNavLink>
							))}
						</SubNav>
					)}
				</div>
				{hasNoEventsAtAll() ? (
					<EmptyState navItem="calendar">
						{t("calendar:events.emptyAll")}{" "}
						<a href={CALENDAR_PAGE}>{t("calendar:events.findOnCalendar")}</a>
					</EmptyState>
				) : shownEvents().length === 0 ? (
					<EmptyState navItem="calendar">
						{t("calendar:events.empty")}
					</EmptyState>
				) : (
					<EventsList events={shownEvents()} />
				)}
			</div>
		</Main>
	);
}

function CalendarFeedPopover(props: { token: string | null }) {
	const { t } = useTranslation(["calendar", "common"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const url = () => (props.token ? eventsIcalFeed(props.token) : null);

	return (
		<SendouPopover
			trigger={
				<SendouButton icon={<LinkIcon />} size="small" variant="outlined">
					{t("calendar:icalFeed")}
				</SendouButton>
			}
			popoverClassName={styles.feedPopover}
		>
			<div class="stack sm">
				<p class="text-xs text-lighter">
					{t("calendar:events.feed.explanation")}
				</p>
				<Show
					when={url()}
					keyed
					fallback={
						<ActionButton
							schema={eventsActionSchema}
							action="GENERATE_CALENDAR_FEED_TOKEN"
							size="small"
						>
							{t("calendar:events.feed.create")}
						</ActionButton>
					}
				>
					{(feedUrl) => (
						<>
							<input
								value={feedUrl}
								readonly
								aria-label={t("calendar:icalFeed")}
							/>
							<SendouButton
								size="miniscule"
								variant="minimal"
								onClick={() => copyToClipboard(feedUrl)}
								icon={copySuccess() ? <Check /> : <Clipboard />}
							>
								{t("common:actions.copyToClipboard")}
							</SendouButton>
							<p class="text-xs text-lighter">
								{t("calendar:events.feed.resetExplanation")}
							</p>
							<ActionButton
								schema={eventsActionSchema}
								action="GENERATE_CALENDAR_FEED_TOKEN"
								size="miniscule"
								variant="minimal-destructive"
								icon={<RefreshCcw />}
							>
								{t("calendar:events.feed.reset")}
							</ActionButton>
						</>
					)}
				</Show>
			</div>
		</SendouPopover>
	);
}
