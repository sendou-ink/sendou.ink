// twin-of: BroadcastPreview.tsx@4d0b0c3cc13e
import { Show } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BroadcastPreview.module.css";

/**
 * An overlay page scaled down to the container's width, exactly as it airs, over a screenshot of the game feed or a
 * stand-in for it.
 */
export function BroadcastPreview(props: {
	src: string;
	title: string;
	/** e.g. to post the overlay a message */
	iframeRef?: (element: HTMLIFrameElement) => void;
	/** Screenshot of the game feed under the overlay. */
	footageUrl?: string | null;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div class={styles.preview}>
			<Show
				when={props.footageUrl}
				fallback={
					<span class={styles.gameplay}>
						{t("broadcast:dashboard.gameplay")}
					</span>
				}
			>
				{(footageUrl) => (
					<img class={styles.footage} src={footageUrl()} alt="" />
				)}
			</Show>
			<Show when={props.src} keyed>
				{(src) => (
					<iframe
						ref={(element) => props.iframeRef?.(element)}
						src={src}
						title={props.title}
						class={styles.iframe}
						// scripts render the overlay and keep it live, same origin lets them reach the stream
						sandbox="allow-scripts allow-same-origin"
					/>
				)}
			</Show>
		</div>
	);
}
