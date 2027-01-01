import { tz } from "@date-fns/tz";
import { defineFileRoute } from "@solidjs/router/fs";
import { format } from "date-fns";
import * as R from "remeda";
import { createMemo, createSignal, For, latest, Show } from "solid-js";
import * as v from "valibot";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import {
	FilterBar,
	type FilterBarPill,
} from "~/components/filter-bar/FilterBar";
import {
	Check,
	Download,
	Funnel,
	Megaphone,
	Star,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { associationsPage } from "~/features/associations/associations-urls";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { DualSelectFormField } from "~/form/fields/DualSelectFormField";
import { TimeRangeFormField } from "~/form/fields/TimeRangeFormField";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { databaseTimestampToDate, localTimeZone } from "~/utils/dates";
import { isDeepEqual } from "~/utils/deep-equal";
import { ogPageImage } from "~/utils/meta-tags";
import { timeString } from "~/utils/schema";
import { navIconUrl, scrimsPage } from "~/utils/urls";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "../../../components/elements/Tabs";
import { Main } from "../../../components/Main";
import * as mutations from "../api/scrim-post-mutations";
import * as queries from "../api/scrim-post-queries";
import { ScrimPostCard, ScrimRequestCard } from "../components/ScrimCard";
import * as Scrim from "../core/Scrim";
import { LUTI_DIVS, SCRIMS_CHANNEL } from "../scrims-constants";
import { ScrimPostsContext, useScrimPosts } from "../scrims-hooks";
import {
	scrimsFiltersSearchParams,
	scrimsSearchParams,
} from "../scrims-search-params";
import type { LutiDiv, ScrimFilters, ScrimPost } from "../scrims-types";
import styles from "./scrims.module.css";

export const route = defineFileRoute("/scrims", {
	preload: ({ location }) => {
		const filters = scrimsFiltersSearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.scrimPosts(filters.associationId);
		void queries.scrimFilters(filters);
	},
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("scrims"),
	href: scrimsPage(),
	type: "IMAGE",
});

type ScrimFiltersData = Awaited<ReturnType<typeof queries.scrimFilters>>;

const DIV_ITEMS = LUTI_DIVS.map((div) => ({ label: div, value: div }));

export default function ScrimsPage() {
	const user = useUser();
	const { t } = useTranslation(["calendar", "scrims"]);
	const { timeZone, isLoaded } = useUserIntlPreference();
	const filtersParams = useLocationSearchParams(scrimsFiltersSearchParams);
	const posts = createLiveData(queries.scrimPosts, () => [
		filtersParams().associationId,
	]);
	const filters = createMemo(() => queries.scrimFilters(filtersParams()));
	useEventsTopic(() => SCRIMS_CHANNEL);
	useLiveQueries([queries.scrimPosts.key]);
	useUserCards(() =>
		Object.values(posts().posts)
			.flat()
			.flatMap((post) => [
				...post.users,
				...post.requests.flatMap((request) => request.users),
			])
			.map((postUser) => postUser.id),
	);
	const [autoScrollToPostId] = useSearchParam(
		scrimsSearchParams,
		"pendingRequestPostId",
	);

	// kept apart from the search param because the search param is cleared after the auto scroll
	const pendingRequestPostId = createMemo<number | null>(
		(previous) => autoScrollToPostId() ?? previous ?? null,
	);

	useMetaTags(() => ({
		title: "Scrims",
		ogTitle: "Splatoon scrim finder",
		description:
			"Schedule scrims against competitive teams. Make your own post or browse available scrims.",
		image: ogPageImage("scrims"),
	}));

	return (
		<Show
			when={isLoaded()}
			fallback={
				<Main>
					<div class={styles.placeholder} />
				</Main>
			}
		>
			<ScrimPostsContext value={posts}>
				<Main class="stack lg">
					<div class="stack horizontal sm items-center flex-wrap">
						{user() ? (
							<LinkButton
								size="small"
								to={associationsPage()}
								variant="outlined"
							>
								{t("scrims:associations.title")}
							</LinkButton>
						) : null}
						<Filters data={filters()} />
					</div>
					<Show when={String(pendingRequestPostId())} keyed>
						{(_pendingRequestPostIdKey) => (
							<ScrimsTabs
								filters={filters().filters}
								pendingRequestPostId={pendingRequestPostId()}
								autoScrollToPostId={autoScrollToPostId()}
							/>
						)}
					</Show>
					<div class="mt-6 text-xs text-center text-lighter">
						{t("calendar:inYourTimeZone")} {timeZone() ?? localTimeZone()}
					</div>
				</Main>
			</ScrimPostsContext>
		</Show>
	);
}

function ScrimsTabs(props: {
	filters: ScrimFilters;
	pendingRequestPostId: number | null;
	autoScrollToPostId: number | null;
}) {
	const user = useUser();
	const { t } = useTranslation(["scrims"]);
	const data = useScrimPosts();

	// the tab shown on mount only, posts changing later (e.g. deleting the last owned one) keep the selected tab
	const defaultSelectedKey = createMemo<string>(
		(previous) =>
			previous ??
			(props.pendingRequestPostId !== null
				? "available"
				: data().posts.owned.length > 0
					? "owned"
					: data().posts.booked.length > 0
						? "booked"
						: "available"),
	);

	return (
		<SendouTabs defaultSelectedKey={defaultSelectedKey()}>
			{user() ? (
				<SendouTabList sticky>
					<SendouTab
						id="available"
						icon={<Megaphone />}
						number={data().posts.neutral.length}
						data-testid="available-scrims-tab"
					>
						{t("scrims:tabs.available")}
					</SendouTab>
					<SendouTab
						id="owned"
						isDisabled={!user()}
						icon={<Download />}
						number={data().posts.owned.length}
					>
						{t("scrims:tabs.owned")}
					</SendouTab>
					<SendouTab
						id="booked"
						isDisabled={!user()}
						icon={<Check />}
						number={data().posts.booked.length}
						data-testid="booked-scrims-tab"
					>
						{t("scrims:tabs.booked")}
					</SendouTab>
				</SendouTabList>
			) : null}
			<SendouTabPanel id="available">
				<Show
					when={data().posts.neutral.length > 0}
					fallback={
						<EmptyState navItem="scrims">
							{t("scrims:noneAvailable")}
						</EmptyState>
					}
				>
					<ScrimsDaySeparatedCards
						posts={data().posts.neutral}
						filters={props.filters}
						pendingRequestPostId={props.pendingRequestPostId}
						autoScrollToPostId={props.autoScrollToPostId}
					/>
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="owned">
				<Show
					when={data().posts.owned.length > 0}
					fallback={
						<EmptyState navItem="scrims">{t("scrims:noOwnedPosts")}</EmptyState>
					}
				>
					<ScrimsDaySeparatedOwnedCards posts={data().posts.owned} />
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="booked">
				<Show
					when={data().posts.booked.length > 0}
					fallback={
						<EmptyState navItem="scrims">
							{t("scrims:noBookedScrims")}
						</EmptyState>
					}
				>
					<ScrimsDaySeparatedBookedCards posts={data().posts.booked} />
				</Show>
			</SendouTabPanel>
		</SendouTabs>
	);
}

function Filters(props: { data: ScrimFiltersData }) {
	const { t } = useTranslation(["scrims", "forms", "common"]);
	const [params, setParams] = useSearchParamsTyped(scrimsSearchParams);
	const saveFiltersAsDefault = useMutation(mutations.saveFiltersAsDefault);

	// once edited the URL is the whole truth, and it is ahead of the query while a change loads;
	// equal filters from a revalidation keep the popovers' half typed drafts
	const filters = createMemo(
		() =>
			params().useDefaults
				? props.data.filters
				: R.pick(params(), ["weekdayTimes", "weekendTimes", "divs"]),
		{ equals: isDeepEqual },
	);

	const writeFilters = (partial: Partial<ScrimFilters>) => {
		setParams({ ...filters(), ...partial, useDefaults: false });
	};

	const timePills: FilterBarPill[] = [
		{
			key: "weekdayTimes",
			get name() {
				return t("scrims:filters.weekdayTimes");
			},
			get formattedValue() {
				const range = filters().weekdayTimes;
				return range ? `${range.start}–${range.end}` : null;
			},
			onRemove: () => writeFilters({ weekdayTimes: null }),
			testId: "weekday-times-filter",
			get popover() {
				return (
					<TimeRangePopover
						name="weekdayTimes"
						value={filters().weekdayTimes}
						onChange={(timeRange) => writeFilters({ weekdayTimes: timeRange })}
					/>
				);
			},
		},
		{
			key: "weekendTimes",
			get name() {
				return t("scrims:filters.weekendTimes");
			},
			get formattedValue() {
				const range = filters().weekendTimes;
				return range ? `${range.start}–${range.end}` : null;
			},
			onRemove: () => writeFilters({ weekendTimes: null }),
			testId: "weekend-times-filter",
			get popover() {
				return (
					<TimeRangePopover
						name="weekendTimes"
						value={filters().weekendTimes}
						onChange={(timeRange) => writeFilters({ weekendTimes: timeRange })}
					/>
				);
			},
		},
		{
			key: "divs",
			get name() {
				return t("scrims:filters.divs");
			},
			get formattedValue() {
				const divs = filters().divs;
				return divs ? `${divs.max}–${divs.min}` : null;
			},
			onRemove: () => writeFilters({ divs: null }),
			testId: "divs-filter",
			get popover() {
				return (
					<DivsPopover
						value={filters().divs}
						onChange={(divs) => writeFilters({ divs })}
					/>
				);
			},
		},
	];

	const associationPill: FilterBarPill = {
		key: "association",
		get name() {
			return t("scrims:filters.association");
		},
		get formattedValue() {
			return props.data.associationFilter?.name ?? null;
		},
		onRemove: () => setParams({ associationId: null }),
		testId: "association-filter",
		get popover() {
			return (
				<SendouSelect
					aria-label={t("scrims:filters.association")}
					items={props.data.associationOptions}
					selectedKey={props.data.associationFilter?.id ?? null}
					onSelectionChange={(key) =>
						setParams({ associationId: key as number | null })
					}
				>
					{(association: { id: number; name: string }) => (
						<SendouSelectItem id={association.id}>
							{association.name}
						</SendouSelectItem>
					)}
				</SendouSelect>
			);
		},
	};

	return (
		<FilterBar
			pills={
				props.data.associationOptions.length > 0
					? [...timePills, associationPill]
					: timePills
			}
			onReset={
				!Scrim.filtersAreDefault(filters()) || props.data.associationFilter
					? () =>
							setParams({
								weekdayTimes: null,
								weekendTimes: null,
								divs: null,
								associationId: null,
								useDefaults: false,
							})
					: undefined
			}
			actions={
				props.data.canSaveAsDefault ? (
					<SendouButton
						icon={<Star />}
						isDisabled={saveFiltersAsDefault.pending()}
						onClick={() => void saveFiltersAsDefault(filters())}
						data-testid="save-filters-as-default-button"
					>
						{t("common:filterBar.saveAsDefault")}
					</SendouButton>
				) : null
			}
		/>
	);
}

function TimeRangePopover(props: {
	name: string;
	value: ScrimFilters["weekdayTimes"];
	onChange: (value: ScrimFilters["weekdayTimes"]) => void;
}) {
	const { t } = useTranslation(["forms"]);
	const [draft, setDraft] = createSeededSignal(() => props.value);

	const handleChange = (timeRange: { start: string; end: string } | null) => {
		setDraft(timeRange);

		if (timeRange === null) {
			props.onChange(null);
			return;
		}

		if (
			v.safeParse(timeString, timeRange.start).success &&
			v.safeParse(timeString, timeRange.end).success
		) {
			props.onChange(timeRange);
		}
	};

	return (
		<TimeRangeFormField
			name={props.name}
			value={latest(draft)}
			onChange={handleChange}
			startLabel={t("forms:labels.start")}
			endLabel={t("forms:labels.end")}
		/>
	);
}

function DivsPopover(props: {
	value: ScrimFilters["divs"];
	onChange: (value: ScrimFilters["divs"]) => void;
}) {
	const { t } = useTranslation(["forms"]);
	const [draft, setDraft] = createSeededSignal(
		(): [LutiDiv | null, LutiDiv | null] => [
			props.value?.max ?? null,
			props.value?.min ?? null,
		],
	);

	const handleChange = (newValue: [LutiDiv | null, LutiDiv | null]) => {
		setDraft(newValue);

		const [max, min] = newValue;
		if (max !== null && min !== null) {
			props.onChange({ max, min });
		} else if (max === null && min === null) {
			props.onChange(null);
		}
	};

	return (
		<DualSelectFormField
			name="divs"
			fields={[
				{ label: t("forms:labels.scrimMaxDiv"), items: DIV_ITEMS },
				{ label: t("forms:labels.scrimMinDiv"), items: DIV_ITEMS },
			]}
			value={latest(draft)}
			onChange={handleChange}
			onBlur={() => {}}
		/>
	);
}

function ScrimsDaySeparatedCards(props: {
	posts: ScrimPost[];
	filters: ScrimFilters;
	pendingRequestPostId: number | null;
	autoScrollToPostId: number | null;
}) {
	const { timeZone } = useUserIntlPreference();

	return (
		<div class="stack lg">
			<For each={postsByDay(props.posts, timeZone())} keyed={([day]) => day}>
				{(dayEntry) => (
					<ScrimsDaySection
						posts={dayEntry()[1]}
						filters={props.filters}
						pendingRequestPostId={props.pendingRequestPostId}
						autoScrollToPostId={props.autoScrollToPostId}
					/>
				)}
			</For>
		</div>
	);
}

function ScrimsDaySection(props: {
	posts: ScrimPost[];
	filters: ScrimFilters;
	pendingRequestPostId: number | null;
	autoScrollToPostId: number | null;
}) {
	const { timeZone } = useUserIntlPreference();
	const user = useUser();
	const [showFiltered, setShowFiltered] = createSignal(false);
	const [showRequestPending, setShowRequestPending] = createSeededSignal(
		() => props.pendingRequestPostId !== null,
	);

	const hasRequested = (post: ScrimPost) =>
		post.requests.some((request) =>
			request.users.some((rUser) => user()?.id === rUser.id),
		);

	const filteredPosts = () =>
		props.posts.filter((post) =>
			Scrim.applyFilters(post, props.filters, timeZone()),
		);

	const pendingRequestsCount = () =>
		filteredPosts().filter(hasRequested).length;

	const shownPosts = () =>
		(showFiltered() ? props.posts : filteredPosts()).filter(
			(post) => showRequestPending() || !hasRequested(post),
		);

	const actionOf = (post: ScrimPost) => {
		if (!user()) return undefined;
		if (hasRequested(post)) return "VIEW_REQUEST";
		if (post.requests.length === 0) return "REQUEST";
		return undefined;
	};

	return (
		<div class="stack md">
			<div class="stack xxs">
				<h2 class="text-sm">
					<LocaleTime
						date={props.posts[0].startsAt}
						options={{
							day: "numeric",
							month: "numeric",
							weekday: "long",
						}}
					/>
				</h2>
				{user() ? (
					<AvailableScrimsFilterButtons
						showFiltered={showFiltered()}
						setShowFiltered={setShowFiltered}
						showRequestPending={showRequestPending()}
						setShowRequestPending={setShowRequestPending}
						pendingRequestsCount={pendingRequestsCount()}
						filteredCount={props.posts.length - filteredPosts().length}
					/>
				) : null}
			</div>
			<div class={styles.cardsGrid}>
				<For each={shownPosts()} keyed={(post) => post.id}>
					{(post) => (
						<ScrimPostCard
							post={post()}
							action={actionOf(post())}
							isFilteredOut={
								showFiltered() &&
								!Scrim.applyFilters(post(), props.filters, timeZone())
							}
							autoScrollIntoView={post().id === props.autoScrollToPostId}
						/>
					)}
				</For>
			</div>
		</div>
	);
}

function AvailableScrimsFilterButtons(props: {
	showFiltered: boolean;
	setShowFiltered: (value: boolean) => void;
	showRequestPending: boolean;
	setShowRequestPending: (value: boolean) => void;
	pendingRequestsCount: number;
	filteredCount: number;
}) {
	const { t } = useTranslation(["scrims"]);

	return (
		<Show when={props.filteredCount !== 0 || props.pendingRequestsCount !== 0}>
			<div class={styles.filterButtons}>
				{props.filteredCount > 0 ? (
					<SendouButton
						variant="minimal"
						size="miniscule"
						onClick={() => props.setShowFiltered(!props.showFiltered)}
						icon={<Funnel />}
						class={props.showFiltered ? styles.active : undefined}
					>
						{props.showFiltered
							? t("scrims:filters.hideFiltered", { count: props.filteredCount })
							: t("scrims:filters.showFiltered", {
									count: props.filteredCount,
								})}
					</SendouButton>
				) : null}
				{props.pendingRequestsCount > 0 ? (
					<SendouButton
						variant="minimal"
						size="miniscule"
						onClick={() =>
							props.setShowRequestPending(!props.showRequestPending)
						}
						icon={<Download />}
						class={props.showRequestPending ? styles.active : undefined}
						data-testid="toggle-pending-requests-button"
					>
						{props.showRequestPending
							? t("scrims:filters.hidePendingRequests", {
									count: props.pendingRequestsCount,
								})
							: t("scrims:filters.showPendingRequests", {
									count: props.pendingRequestsCount,
								})}
					</SendouButton>
				) : null}
			</div>
		</Show>
	);
}

function ScrimsDaySeparatedOwnedCards(props: { posts: ScrimPost[] }) {
	const { timeZone } = useUserIntlPreference();
	const { t } = useTranslation(["scrims"]);
	const user = useUser();

	const canDelete = (post: ScrimPost) => {
		const viewer = user();
		const isAccepted = post.requests.some((request) => request.isAccepted);

		return Boolean(
			viewer && post.permissions.DELETE_POST.includes(viewer.id) && !isAccepted,
		);
	};
	const canAccept = (post: ScrimPost) => {
		const viewer = user();

		return Boolean(
			viewer && post.permissions.MANAGE_REQUESTS.includes(viewer.id),
		);
	};

	return (
		<div class="stack lg">
			<For each={postsByDay(props.posts, timeZone())} keyed={([day]) => day}>
				{(dayEntry) => (
					<div class="stack md">
						<h2 class="text-sm">
							<DayHeading posts={dayEntry()[1]} />
						</h2>
						<div class="stack lg">
							<For each={dayEntry()[1]} keyed={(post) => post.id}>
								{(post) => (
									<div class="stack sm">
										<ScrimPostCard
											post={post()}
											action={canDelete(post()) ? "DELETE" : undefined}
										/>
										<Show
											when={post().requests.length > 0}
											fallback={
												<div class="text-lighter text-lg font-bold mt-2 text-center">
													{t("scrims:noRequestsYet")}
												</div>
											}
										>
											<div class="stack sm">
												<For
													each={post().requests}
													keyed={(request) => request.id}
												>
													{(request) => (
														<ScrimRequestCard
															request={request()}
															postStartTime={post().startsAt}
															canAccept={canAccept(post())}
														/>
													)}
												</For>
											</div>
										</Show>
									</div>
								)}
							</For>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function ScrimsDaySeparatedBookedCards(props: { posts: ScrimPost[] }) {
	const { timeZone } = useUserIntlPreference();

	return (
		<div class="stack lg">
			<For each={postsByDay(props.posts, timeZone())} keyed={([day]) => day}>
				{(dayEntry) => (
					<div class="stack md">
						<h2 class="text-sm">
							<DayHeading posts={dayEntry()[1]} />
						</h2>
						<div class="stack lg">
							<For each={dayEntry()[1]} keyed={(post) => post.id}>
								{(post) => (
									<div class="stack sm">
										<ScrimPostCard post={post()} action="CONTACT" />
										<Show
											when={post().requests.find(
												(request) => request.isAccepted,
											)}
										>
											{(acceptedRequest) => (
												<ScrimRequestCard
													request={acceptedRequest()}
													postStartTime={post().startsAt}
													canAccept={false}
													showFooter={false}
												/>
											)}
										</Show>
									</div>
								)}
							</For>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function DayHeading(props: { posts: ScrimPost[] }) {
	return (
		<LocaleTime
			date={props.posts[0].startsAt}
			options={{
				day: "numeric",
				month: "numeric",
				weekday: "long",
			}}
		/>
	);
}

function postsByDay(posts: ScrimPost[], timeZone: string | undefined) {
	const grouped = R.groupBy(posts, (post) =>
		format(databaseTimestampToDate(post.startsAt), "yyyy-MM-dd", {
			in: timeZone ? tz(timeZone) : undefined,
		}),
	);

	return Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
}
