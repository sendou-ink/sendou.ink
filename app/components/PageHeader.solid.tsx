// twin-of: PageHeader.tsx@ecd5e91c088c
import type { JSX } from "@solidjs/web";
import { children } from "solid-js";
import styles from "./PageHeader.module.css";

/** Page title row: optional leading image, title with an optional subtitle below and on the right a back link (`<BackLink />`) with optional actions before it. */
export function PageHeader(props: {
	image?: JSX.Element;
	title: JSX.Element;
	subtitle?: JSX.Element;
	back?: JSX.Element;
	/** Actions shown next to the back link, or on their own row on narrow screens */
	children?: JSX.Element;
}) {
	const subtitle = children(() => props.subtitle);
	const back = children(() => props.back);
	const actions = children(() => props.children);

	return (
		<header class={styles.pageHeader}>
			<div class={styles.grid}>
				<div class={styles.heading}>
					{props.image}
					<div class={styles.titles}>
						<h1 class={styles.title}>{props.title}</h1>
						{subtitle() ? (
							<div class={styles.subtitle}>{subtitle()}</div>
						) : null}
					</div>
				</div>
				{back() ? <div class={styles.back}>{back()}</div> : null}
				{actions() ? <div class={styles.actions}>{actions()}</div> : null}
			</div>
		</header>
	);
}
