import type { JSX } from "@solidjs/web";
import { navIconUrl } from "~/utils/urls";
import styles from "./EmptyState.module.css";
import { Image } from "./Image";

interface EmptyStateProps {
	/** Name of a nav icon (see nav-items.ts) shown faded above the text, left out for a feature without one */
	navItem?: string;
	children: JSX.Element;
	/** E.g. a button to create the first item or to clear the filters. */
	action?: JSX.Element;
}

/** Message for a page or tab with no content, with the feature's nav icon above it when it has one. */
export function EmptyState(props: EmptyStateProps) {
	return (
		<div class={styles.container}>
			{props.navItem ? (
				<Image
					alt=""
					class={styles.icon}
					containerClassName={styles.iconContainer}
					path={navIconUrl(props.navItem)}
				/>
			) : null}
			<div class={styles.text}>{props.children}</div>
			{props.action}
		</div>
	);
}
