// twin-of: SceneBackdrop.tsx@5ef7f725cd85
import { isServer } from "@solidjs/web";
import { Show } from "solid-js";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import type { StageId } from "~/modules/in-game-lists/types";
import { stageVideoUrl } from "~/utils/urls";
import layout from "./SceneBackdrop.layout.module.css";
import look from "./SceneBackdrop.module.css";

const styles = combineStyles(look, layout);

/** Background of the full screen scenes, plain by default so themes can bring their own. */
export function SceneBackdrop(props: {
	/** `alert` adds warning stripes, e.g. for technical difficulties. */
	variant?: "alert";
	/** Plays a flyover of the stage behind the scene. */
	stageId?: StageId;
}) {
	return (
		<div
			class={styles.backdrop}
			data-variant={props.variant}
			data-part="backdrop"
		>
			<Show
				when={
					typeof props.stageId === "number" ? String(props.stageId) : undefined
				}
				keyed
			>
				{(stageId) => (
					<>
						<video
							src={stageVideoUrl(Number(stageId) as StageId)}
							class={styles.video}
							autoplay
							// a property, as React set it on the client (its server render writes the attribute)
							muted={isServer ? true : undefined}
							ref={(video) => {
								video.muted = true;
							}}
							loop
							playsinline
							data-part="backdrop-video"
						/>
						<div class={styles.vignette} data-part="backdrop-vignette" />
					</>
				)}
			</Show>
			{props.variant === "alert" ? <div class={styles.alertStripes} /> : null}
		</div>
	);
}
