// twin-of: CoachMinimap.tsx@c4e90591063e
/**
 * Coach mode's map as the POV player last opened it in the game the video is
 * in, and how long before the video's time that was. It fills whichever place
 * it has, beside the video or swapped into the video's; clicking it swaps.
 * When given, a corner button opens the map in the map planner.
 */
import { Show } from "solid-js";
import { Image } from "~/components/Image";
import { formatMinutesSeconds } from "~/utils/duration";
import { navIconUrl } from "~/utils/urls";
import styles from "./CoachMinimap.module.css";
import type { VodMinimapUrl } from "./vod-data";

export function CoachMinimap(props: {
	/** the latest of the game's minimaps up to the video's time */
	minimap: VodMinimapUrl | undefined;
	/** seconds into the video the player is at */
	currentTime: number;
	isInGame: boolean;
	/** false when swapped into the video's place */
	isBesideVideo: boolean;
	/** undefined when there's no video or no map to swap */
	onSwap: (() => void) | undefined;
	onOpenPlanner?: () => void;
}) {
	const content = () => (
		<Show
			when={props.minimap}
			fallback={
				<span class={styles.empty}>
					{props.isInGame ? "Map not opened yet this game" : "No game playing"}
				</span>
			}
		>
			{(minimap) => (
				<>
					<img
						class={styles.image}
						src={minimap().url}
						alt="The map when last opened"
					/>
					<span class={styles.ago}>
						Map · {seenAgo(props.currentTime - minimap().t)}
					</span>
				</>
			)}
		</Show>
	);

	return (
		<div class={[styles.minimap, props.isBesideVideo && styles.besideVideo]}>
			{props.onSwap ? (
				<button
					type="button"
					class={styles.swap}
					title="Swap with the video"
					onClick={() => props.onSwap?.()}
				>
					{content()}
				</button>
			) : (
				content()
			)}
			{props.onOpenPlanner ? (
				<button
					type="button"
					class={styles.planner}
					title="Open this moment of the game in the map planner in a new tab"
					onClick={() => props.onOpenPlanner?.()}
				>
					<Image path={navIconUrl("plans")} alt="" size={20} />
					Planner
				</button>
			) : null}
		</div>
	);
}

function seenAgo(seconds: number): string {
	if (seconds < 1) return "now";
	if (seconds < 60) return `${Math.floor(seconds)}s ago`;
	return `${formatMinutesSeconds(seconds)} ago`;
}
