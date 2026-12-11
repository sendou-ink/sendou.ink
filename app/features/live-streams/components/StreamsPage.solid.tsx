// twin-of: StreamsPage.tsx@5ada45735152
import type { JSX } from "@solidjs/web";
import { children, Show } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { StreamHelpDialog } from "./StreamHelpDialog";
import styles from "./StreamsPage.module.css";

/** Stream cards in a grid with help on getting your own stream shown below, or an empty state when nobody is live. */
export function StreamsPage(props: {
	navItem: string;
	emptyText: string;
	children: JSX.Element;
}) {
	const cards = children(() => props.children);

	return (
		<Show
			when={cards.toArray().length > 0}
			fallback={
				<EmptyState navItem={props.navItem}>
					{props.emptyText}
					<StreamHelpDialog class="mt-4" />
				</EmptyState>
			}
		>
			<div class="stack lg">
				<div class={styles.grid}>{cards()}</div>
				<StreamHelpDialog />
			</div>
		</Show>
	);
}
