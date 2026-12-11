// twin-of: feed-sources.tsx@96dd8f628a85
import { Avatar } from "~/components/Avatar";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { navIconUrl } from "~/utils/urls";
import {
	FEED_ITEM_TYPES,
	type FeedItemTypeDefinition,
} from "../feed-constants";
import { feedSearchParams } from "../feed-search-params";
import {
	FEED_SOURCE_FEATURES,
	FEED_SOURCE_NONE,
	type FeedSource,
	type FeedSourceAlgorithm,
	type FeedSourceAudience,
	type FeedSourceFeature,
	type FeedSourcePlacement,
	type ProposedFeedItem,
} from "../feed-sources-constants";
import styles from "./feed-sources.module.css";

const AUDIENCE_LABELS: Record<FeedSourceAudience, string> = {
	SELF: "You",
	TEAM: "Your team",
	FRIENDS: "Friends",
	FOLLOWING: "Following",
	NETWORK: "Friends of friends",
	EVERYONE: "Everyone",
	LFG: "Others looking (LFG)",
	ASSOCIATION: "Association members",
	PLUS_TIER: "Plus tier members",
};

const PLACEMENT_LABELS: Record<FeedSourcePlacement, string> = {
	FEED: "Feed",
	PINNED: "Pinned",
};

const LEGEND_AUDIENCES: FeedSourceAudience[] = [
	"SELF",
	"TEAM",
	"FRIENDS",
	"FOLLOWING",
	"NETWORK",
	"EVERYONE",
	"LFG",
];

export default function FeedSourcesPage() {
	const allSources = FEED_SOURCE_FEATURES.flatMap((feature) => feature.sources);
	const prototypeCount = allSources.filter(
		(source) => typeof source.item === "string",
	).length;

	return (
		<Main class={styles.page}>
			<header class="stack sm">
				<h1 class={styles.title}>Feed sources</h1>
				<p class={styles.lede}>
					Every feature and the feed items it could create: when each one
					appears, who sees it and what the post would say.{" "}
					<b>{allSources.length} item types</b> from{" "}
					<b>{FEED_SOURCE_FEATURES.length} features</b>. {prototypeCount} are
					already on the{" "}
					<a href={feedSearchParams.href("/", { test: true })}>test feed</a>,
					the other {allSources.length - prototypeCount} are new ideas. Example
					names are fictional.
				</p>
			</header>
			<div class={styles.legend}>
				<div class={styles.legendBox}>
					<h2 class={styles.legendTitle}>Placement</h2>
					<div class={styles.tags}>
						{(Object.keys(PLACEMENT_LABELS) as FeedSourcePlacement[]).map(
							(placement) => (
								<PlacementTag placement={placement} />
							),
						)}
					</div>
					<p class={styles.legendText}>
						Feed items are ranked. Pinned items are things you need to act on,
						shown above the feed. The live strip shows what's happening right
						now. Some items also have an action button right on the post.
					</p>
				</div>
				<div class={styles.legendBox}>
					<h2 class={styles.legendTitle}>Seen by</h2>
					<div class={styles.tags}>
						{LEGEND_AUDIENCES.map((audience) => (
							<span class={styles.audience}>{AUDIENCE_LABELS[audience]}</span>
						))}
					</div>
					<p class={styles.legendText}>
						Following assumes a follow feature for players, teams, orgs and
						artists, which doesn't exist yet.
					</p>
				</div>
			</div>
			<nav class={styles.index} aria-label="Features">
				{FEED_SOURCE_FEATURES.map((feature) => (
					<a href={`#${featureAnchor(feature.name)}`}>
						{feature.name}
						<span class="text-lighter">{feature.sources.length}</span>
					</a>
				))}
				<a href="#no-feed-items">
					No feed items
					<span class="text-lighter">{FEED_SOURCE_NONE.length}</span>
				</a>
			</nav>
			{FEED_SOURCE_FEATURES.map((feature) => (
				<FeatureSection feature={feature} />
			))}
			<section id="no-feed-items" class={styles.feature}>
				<header class={styles.featureHeader}>
					<h2 class={styles.featureName}>No feed items</h2>
				</header>
				<ul class={styles.noneList}>
					{FEED_SOURCE_NONE.map((none) => (
						<li>
							<b>{none.name}</b>
							<span class="text-lighter">{none.reason}</span>
						</li>
					))}
				</ul>
			</section>
		</Main>
	);
}

function FeatureSection(props: { feature: FeedSourceFeature }) {
	const newCount = () =>
		props.feature.sources.filter((source) => typeof source.item !== "string")
			.length;

	return (
		<section id={featureAnchor(props.feature.name)} class={styles.feature}>
			<header class={styles.featureHeader}>
				{props.feature.navIcon ? (
					<Image path={navIconUrl(props.feature.navIcon)} alt="" size={32} />
				) : null}
				<h2 class={styles.featureName}>{props.feature.name}</h2>
				<span class="text-xs text-lighter">
					{props.feature.sources.length} item
					{props.feature.sources.length === 1 ? "" : "s"}
					{newCount() > 0 ? ` · ${newCount()} new` : ""}
				</span>
			</header>
			{props.feature.note ? (
				<p class={[styles.note, "text-lighter"]}>{props.feature.note}</p>
			) : null}
			{props.feature.algorithm ? (
				<AlgorithmBox algorithm={props.feature.algorithm} />
			) : null}
			<ul class={styles.sources}>
				{props.feature.sources.map((source) => (
					<SourceCard source={source} />
				))}
			</ul>
		</section>
	);
}

function SourceCard(props: { source: FeedSource }) {
	const details = () => sourceDetails(props.source);

	return (
		<li class={styles.source}>
			<div class={styles.sourceHeader}>
				<h3 class={styles.sourceName}>{details().name}</h3>
				<PlacementTag placement={details().placement} />
				<span
					class={[
						styles.tag,
						details().isInPrototype ? styles.tagPrototype : styles.tagNew,
					]}
				>
					{details().isInPrototype ? "In prototype" : "New idea"}
				</span>
				<code class={styles.key}>{details().key}</code>
			</div>
			<dl class={styles.facts}>
				<dt>When</dt>
				<dd>{props.source.when}</dd>
				<dt>Seen by</dt>
				<dd class={styles.tags}>
					{details().audience.map((audience) => (
						<span class={styles.audience}>{AUDIENCE_LABELS[audience]}</span>
					))}
				</dd>
				{props.source.action ? (
					<>
						<dt>Action</dt>
						<dd>
							<span class={styles.actionButton}>{props.source.action}</span>
						</dd>
					</>
				) : null}
				<dt>Example</dt>
				<dd>
					<div class={styles.examplePost}>
						<Avatar identiconInput={props.source.example.actor} size="xxsm" />
						<p>
							{props.source.example.text
								.split("**")
								.map((part, i) => (i % 2 === 1 ? <b>{part}</b> : part))}
						</p>
					</div>
				</dd>
			</dl>
		</li>
	);
}

function AlgorithmBox(props: { algorithm: FeedSourceAlgorithm }) {
	return (
		<div class={styles.algorithm}>
			<h3 class={styles.algorithmTitle}>How items are picked</h3>
			<dl class={styles.facts}>
				<dt>Gate</dt>
				<dd>{props.algorithm.gate}</dd>
				<dt>Signals</dt>
				<dd>
					<div class={styles.signalsWrap}>
						<table class={styles.signals}>
							<thead>
								<tr>
									<th>Signal</th>
									<th>Measured from</th>
									<th>Scoring</th>
								</tr>
							</thead>
							<tbody>
								{props.algorithm.signals.map((signal) => (
									<tr>
										<th scope="row">{signal.name}</th>
										<td data-label="Measured from">{signal.measure}</td>
										<td data-label="Scoring">{signal.scoring}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</dd>
				<dt>Decision</dt>
				<dd>{props.algorithm.decision}</dd>
				{props.algorithm.workedExample ? (
					<>
						<dt>Example</dt>
						<dd class={styles.workedExample}>
							{props.algorithm.workedExample}
						</dd>
					</>
				) : null}
				{props.algorithm.openQuestions ? (
					<>
						<dt>Open</dt>
						<dd>
							<ul class={styles.openQuestions}>
								{props.algorithm.openQuestions.map((question) => (
									<li>{question}</li>
								))}
							</ul>
						</dd>
					</>
				) : null}
			</dl>
		</div>
	);
}

function PlacementTag(props: { placement: FeedSourcePlacement }) {
	return (
		<span
			class={[
				styles.tag,
				{
					[styles.tagFeed]: props.placement === "FEED",
					[styles.tagPinned]: props.placement === "PINNED",
				},
			]}
		>
			{PLACEMENT_LABELS[props.placement]}
		</span>
	);
}

function sourceDetails(source: FeedSource): ProposedFeedItem & {
	isInPrototype: boolean;
} {
	if (typeof source.item !== "string") {
		return { ...source.item, isInPrototype: false };
	}

	const definition: FeedItemTypeDefinition = FEED_ITEM_TYPES[source.item];

	return {
		key: source.item,
		name: definition.name,
		audience: definition.audience,
		placement: definition.isPinned ? "PINNED" : "FEED",
		isInPrototype: true,
	};
}

function featureAnchor(name: string) {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
