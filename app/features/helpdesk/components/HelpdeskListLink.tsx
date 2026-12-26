import type { JSX } from "@solidjs/web";
import { ChevronRight } from "~/components/icons/lucide";
import styles from "./HelpdeskListLink.module.css";

/** A row of the helpdesk's lists: an icon, a title with a line under it, something small at the end (e.g. a status icon) and a chevron. */
export function HelpdeskListLink(props: {
	to: string;
	icon: JSX.Element;
	title: string;
	subtitle?: string | null;
	end?: JSX.Element;
}) {
	return (
		<a href={props.to} class={styles.row}>
			{props.icon}
			<span class={styles.texts}>
				<span class={styles.title}>{props.title}</span>
				{props.subtitle ? (
					<span class={styles.subtitle}>{props.subtitle}</span>
				) : null}
			</span>
			{props.end}
			<ChevronRight class={styles.chevron} size={18} aria-hidden="true" />
		</a>
	);
}
