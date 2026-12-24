import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { Image } from "~/components/Image";
import { CircleCheck } from "~/components/icons/lucide";
import { useSearchParam } from "~/modules/search-params/hooks";
import { navIconUrl } from "~/utils/urls";
import type { FeedItem } from "../core/FeedItems.server";
import type { FeedPageData } from "../core/FeedPage.server";
import type { ScoreBreakdown } from "../core/FeedRanking";
import { FEED_CATEGORIES } from "../feed-categories";
import { FEED_ITEM_TYPES } from "../feed-constants";
import { feedSearchParams } from "../feed-search-params";
import { feedItemPage } from "../feed-urls";
import styles from "./Feed.module.css";
import { FeedItemCard } from "./FeedItemCard";
import { FeedSidebar } from "./FeedSidebar";

const TABS = [
	{ id: "ALL", label: "For you" },
	{ id: "FRIENDS", label: "Friends" },
] as const;

/** The viewer's feed with its filter tabs and the rotations sidebar. */
export function Feed(props: {
	data: FeedPageData;
	/** Dev only: lets the feed of any user be picked */
	canViewAs?: boolean;
	headerEnd?: JSX.Element;
	footer?: JSX.Element;
}) {
	const [tabParam, setTabParam] = useSearchParam(feedSearchParams, "tab");
	const [viewAs] = useSearchParam(feedSearchParams, "viewAs");
	const filter = () => tabParam() ?? "ALL";
	const setFilter = (id: ReturnType<typeof filter>) =>
		setTabParam(id === "ALL" ? null : id, {
			replace: true,
			preventScrollReset: true,
		});

	const activity = () =>
		props.data.activity.filter((item) => {
			const definition = FEED_ITEM_TYPES[item.type];
			if (filter() === "ALL") return true;
			if (filter() === "FRIENDS") return item.relation === "FRIEND";

			return definition.category === filter();
		});

	return (
		<div class={styles.layout}>
			<div class={styles.feed}>
				<div class={styles.header}>
					<h1 class={styles.title}>Home</h1>
					{props.headerEnd}
				</div>
				{props.canViewAs ? <ViewAsPicker viewer={props.data.viewer} /> : null}
				<section class={styles.timeline}>
					<nav class={styles.tabs} aria-label="Filter feed">
						{TABS.map((tab) => (
							<button
								type="button"
								class={[
									styles.tab,
									{ [styles.tabSelected]: filter() === tab.id },
								]}
								aria-pressed={filter() === tab.id ? "true" : "false"}
								data-label={tab.label}
								onClick={() => setFilter(tab.id)}
							>
								{tab.label}
							</button>
						))}
						{FEED_CATEGORIES.map((category) => (
							<button
								type="button"
								class={[
									styles.tab,
									styles.tabIcon,
									{ [styles.tabSelected]: filter() === category.id },
								]}
								aria-pressed={filter() === category.id ? "true" : "false"}
								aria-label={category.label}
								title={category.label}
								onClick={() => setFilter(category.id)}
							>
								<Image path={navIconUrl(category.navIcon)} alt="" size={22} />
							</button>
						))}
					</nav>
					<Show when={filter() === "ALL"}>
						<For each={props.data.pinned} keyed={(item) => item.id}>
							{(item) => (
								<FeedCard item={item()} data={props.data} viewAs={viewAs()} />
							)}
						</For>
					</Show>
					<For each={activity()} keyed={(item) => item.id}>
						{(item) => (
							<FeedCard
								item={item()}
								score={item().score}
								data={props.data}
								viewAs={viewAs()}
							/>
						)}
					</For>
					<div class={styles.caughtUp}>
						<CircleCheck size={32} class={styles.caughtUpIcon} />
						All caught up!
					</div>
				</section>
				{props.footer}
			</div>
			<FeedSidebar
				rotations={props.data.rotations}
				now={props.data.rotationsNow}
			/>
		</div>
	);
}

function FeedCard(props: {
	item: FeedItem;
	score?: ScoreBreakdown | null;
	data: FeedPageData;
	viewAs: number | null;
}) {
	return (
		<FeedItemCard
			item={props.item}
			now={props.data.now}
			interactions={props.data.interactions[props.item.id]}
			sharerId={props.data.viewer.id}
			href={feedItemPage(props.item.id, { viewAs: props.viewAs })}
			score={props.score}
		/>
	);
}

function ViewAsPicker(props: { viewer: FeedPageData["viewer"] }) {
	const [viewAs, setViewAs] = useSearchParam(feedSearchParams, "viewAs");

	return (
		<div class={styles.viewAs}>
			<Show when={String(viewAs() ?? "self")} keyed>
				{(_pickerKey) => (
					<UserSearch
						label="View the feed of"
						initialUserId={props.viewer.id}
						onChange={(user) => {
							if (user) setViewAs(user.id);
						}}
					/>
				)}
			</Show>
			{viewAs() ? (
				<SendouButton
					size="small"
					variant="outlined"
					onClick={() => setViewAs(null)}
				>
					Back to own feed
				</SendouButton>
			) : null}
		</div>
	);
}
