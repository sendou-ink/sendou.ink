// twin-of: EventFeed.tsx@704ef788746e
/** The latest reads of a running capture as one-line rows, newest first. */
import * as R from "remeda";
import { For, Show } from "solid-js";
import { formatDuration } from "~/utils/duration";
import { DEATH_EVENT_TYPE } from "../core/detectors/death/index";
import { JUDD_FLAG_EVENT_TYPE } from "../core/detectors/judd/index";
import { KILL_EVENT_TYPE } from "../core/detectors/kill/index";
import { MAP_START_EVENT_TYPE } from "../core/detectors/map-start/index";
import { SCOREBOARD_EVENT_TYPE } from "../core/detectors/scoreboard/index";
import { SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../core/detectors/scoreboard-battle-log/index";
import { SCOREBOARD_OWN_EVENT_TYPE } from "../core/detectors/scoreboard-own/index";
import { X_RANK_POSITION_EVENT_TYPE } from "../core/detectors/x-rank/position";
import { X_SET_COUNT_EVENT_TYPE } from "../core/detectors/x-rank/set-count";
import { X_SET_RESULT_EVENT_TYPE } from "../core/detectors/x-rank/set-result";
import {
	modeLabel,
	stageLabel,
	xRankPositionLabel,
	xSetCountLabel,
	xSetResultLabel,
} from "../core/labels";
import type { ScannerMatch } from "../core/scanner-match";
import styles from "./EventFeed.module.css";
import { EventTypeIcon } from "./EventTypeIcon";
import type { ScanEvent } from "./session-data";

const FEED_LENGTH = 6;

interface FeedItem {
	t: number;
	type: string;
	label: string;
}

export function EventFeed(props: {
	events: ScanEvent[];
	matches: ScannerMatch[];
	originT: number;
}) {
	const items = () =>
		R.pipe(
			[
				...props.events.flatMap((event) => {
					const label = eventLabel(event);
					return label === null
						? []
						: [{ t: event.t, type: event.type, label }];
				}),
				// the builder's splats, not the raw feed reads: each stack change re-reads the same rows
				...props.matches.flatMap((match) =>
					(match.kills ?? []).map(
						(kill): FeedItem => ({
							t: kill.t,
							type: KILL_EVENT_TYPE,
							label: kill.name ? `Splatted ${kill.name}` : "Splat",
						}),
					),
				),
			],
			R.sortBy([R.prop("t"), "desc"]),
			R.take(FEED_LENGTH),
			withUniqueKeys,
		);

	return (
		<ol class={styles.feed}>
			<Show
				when={items().length > 0}
				fallback={<li class={styles.empty}>Waiting for the first read…</li>}
			>
				<For each={items()} keyed={(item) => item.key}>
					{(item) => (
						<li class={styles.item}>
							<span class={styles.icon}>
								<EventTypeIcon type={item().type} size={14} />
							</span>
							<span class={styles.time}>
								{formatDuration(item().t - props.originT)}
							</span>
							<span class="truncate">{item().label}</span>
						</li>
					)}
				</For>
			</Show>
		</ol>
	);
}

/** `t` is whole seconds, so e.g. a double splat shares type and `t` */
function withUniqueKeys(items: FeedItem[]) {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const base = `${item.type}-${item.t}-${item.label}`;
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		return { ...item, key: `${base}-${count}` };
	});
}

function eventLabel(event: ScanEvent): string | null {
	switch (event.type) {
		case MAP_START_EVENT_TYPE: {
			const { data } = event;
			const what = [modeLabel(data.mode), stageLabel(data.stage)]
				.filter(Boolean)
				.join(" on ");
			return what ? `Game started: ${what}` : "Game started";
		}
		case DEATH_EVENT_TYPE: {
			const { name } = event.data;
			return name ? `Splatted by ${name}` : "Splatted";
		}
		case JUDD_FLAG_EVENT_TYPE:
			return "Judd raised the flag";
		case SCOREBOARD_EVENT_TYPE:
			return "Results screen read";
		case SCOREBOARD_OWN_EVENT_TYPE:
			return "Personal results read";
		case SCOREBOARD_BATTLE_LOG_EVENT_TYPE:
			return "Battle history read";
		case X_SET_COUNT_EVENT_TYPE:
			return `X Battle set ${xSetCountLabel(event.data)}`;
		case X_SET_RESULT_EVENT_TYPE:
			return `X Battle set over: ${xSetResultLabel(event.data)}`;
		case X_RANK_POSITION_EVENT_TYPE:
			return `X Rank position ${xRankPositionLabel(event.data)}`;
		default:
			return null;
	}
}
