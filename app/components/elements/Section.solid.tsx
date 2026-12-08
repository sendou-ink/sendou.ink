// twin-of: Section.tsx@ccf9f621ffd9
import type { JSX } from "@solidjs/web";
import { children } from "solid-js";
import type { LucideIcon } from "~/components/icons/lucide";
import styles from "./Section.module.css";

/** Card-like container used to group related content, with an optional header row of title, action and icon. */
export function SendouSection(props: {
	title?: string;
	icon?: LucideIcon;
	/** Rendered at the end of the header row, e.g. a "Show all" button. Only shown together with `title`. */
	action?: JSX.Element;
	/** Space between the header and the content. */
	gap?: "md" | "lg";
	class?: string;
	children: JSX.Element;
}) {
	const action = children(() => props.action);

	return (
		<section
			class={[
				styles.section,
				{ [styles.gapLg]: props.gap === "lg" },
				props.class,
			]}
		>
			{props.title ? (
				<header class={styles.header}>
					<h2 class={styles.title}>{props.title}</h2>
					{action() ? <div class={styles.action}>{action()}</div> : null}
					{props.icon ? <props.icon class={styles.icon} size={16} /> : null}
				</header>
			) : null}
			{props.children}
		</section>
	);
}
