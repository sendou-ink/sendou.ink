// twin-of: CustomImageTile.tsx@0bf59aef2153
import type { JSX } from "@solidjs/web";
import { children as resolveChildren } from "solid-js";
import type { ChatCustomImageKind } from "~/db/tables";
import { customChatImageUrl } from "~/utils/urls";
import styles from "./CustomImageTile.module.css";

/**
 * A custom sticker or emote as a card: its name (an emote's as `:shortcode:`) over its image, with what
 * can be done to it (`children`) below.
 */
export function CustomImageTile(props: {
	kind: ChatCustomImageKind;
	name: string;
	fileName: string;
	children?: JSX.Element;
	"data-testid"?: string;
}) {
	const shownName = () =>
		props.kind === "EMOTE" ? `:${props.name}:` : props.name;
	const actions = resolveChildren(() => props.children);

	return (
		<div class={styles.tile} data-testid={props["data-testid"]}>
			<span class={styles.name} title={shownName()}>
				{shownName()}
			</span>
			<div class={styles.imageBox}>
				<img
					src={customChatImageUrl(props.fileName)}
					alt=""
					class={[
						styles.image,
						{ [styles.emoteImage]: props.kind === "EMOTE" },
					]}
				/>
			</div>
			{actions.toArray().length > 0 ? (
				<div class={styles.actions}>{actions()}</div>
			) : null}
		</div>
	);
}
