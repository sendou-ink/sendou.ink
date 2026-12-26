import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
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
import * as scheduleQueries from "~/features/availability/api/schedule-queries";
import { scheduleWeekSearchParams } from "~/features/availability/availability-search-params";
import { MySchedule } from "~/features/availability/components/MySchedule";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { CALENDAR_PAGE, EVENTS_PAGE } from "~/utils/urls";
import * as mutations from "../api/events-mutations";
import * as queries from "../api/events-queries";
import {
	calendarEventsSearchParams,
	VIEW_FILTERS,
	type ViewFilter,
} from "../calendar-search-params";
import { eventsIcalFeed } from "../calendar-urls";
import styles from "./events.module.css";

export const route = defineFileRoute("/events", {
	preload: () => {
		void queries.userEvents();
		void queries.calendarFeedToken();
		void scheduleQueries.mySchedule();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["calendar", "schedule"],
};

export default function EventsPage() {
	const { t } = useTranslation(["calendar"]);
	const events = createMemo(() => queries.userEvents());
	const mySchedule = createMemo(() => scheduleQueries.mySchedule());
	const calendarFeedToken = createMemo(() => queries.calendarFeedToken());
	const [viewParam] = useSearchParam(calendarEventsSearchParams, "view");
	const [week] = useSearchParam(scheduleWeekSearchParams, "week");

	useMetaTags(() => ({
		title: "Events",
		image: ogPageImage("calendar"),
	}));

	const defaultFilter = () =>
		VIEW_FILTERS.find((key) => events()[key].length > 0) ?? "registered";
	const filter = () => viewParam() ?? defaultFilter();

	const viewLabels = (): Record<ViewFilter, string> => ({
		registered: `${t("calendar:events.view.registered")} (${events().registered.length})`,
		hosting: `${t("calendar:events.view.hosting")} (${events().hosting.length})`,
		scrims: `${t("calendar:events.view.scrims")} (${events().scrims.length})`,
		team: `${t("calendar:events.view.team")} (${events().team.length})`,
		saved: `${t("calendar:events.view.saved")} (${events().saved.length})`,
		organization: `${t("calendar:events.view.organization")} (${events().organization.length})`,
	});

	const shownEvents = () => events()[filter()];

	const hasNoEventsAtAll = () =>
		VIEW_FILTERS.every((key) => events()[key].length === 0);

	return (
		<Main class="stack lg">
			{/* keyed on the week and timezone so a revalidation across Monday midnight or into
			    another timezone resets the editor instead of leaving it holding the old days */}
			<Show
				when={`${mySchedule().schedule.timezone}-${mySchedule().schedule.weeks[0].weekStartsAt}`}
				keyed
			>
				{(_scheduleKey) => (
					<MySchedule data={mySchedule().schedule} teams={mySchedule().teams} />
				)}
			</Show>
			<div>
				<div class={styles.eventsListHeader}>
					<div class="stack horizontal sm items-center">
						<h2 class="text-lg mx-2">{t("calendar:events.title")}</h2>
						<CalendarFeedPopover token={calendarFeedToken()} />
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
	const generateToken = useMutation(mutations.generateCalendarFeedToken);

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
						<SendouButton
							size="small"
							isPending={generateToken.pending()}
							onClick={() => void generateToken()}
						>
							{t("calendar:events.feed.create")}
						</SendouButton>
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
							<SendouButton
								size="miniscule"
								variant="minimal-destructive"
								icon={<RefreshCcw />}
								isPending={generateToken.pending()}
								onClick={() => void generateToken()}
							>
								{t("calendar:events.feed.reset")}
							</SendouButton>
						</>
					)}
				</Show>
			</div>
		</SendouPopover>
	);
}
