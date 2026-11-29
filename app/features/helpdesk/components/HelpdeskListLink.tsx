import { ChevronRight } from "lucide-react";
import type * as React from "react";
import { Link } from "react-router";
import styles from "./HelpdeskListLink.module.css";

/** A row of the helpdesk's lists: an icon, a title with a line under it, something small at the end (e.g. a status icon) and a chevron. */
export function HelpdeskListLink({
	to,
	icon,
	title,
	subtitle,
	end,
}: {
	to: string;
	icon: React.ReactNode;
	title: React.ReactNode;
	subtitle?: React.ReactNode;
	end?: React.ReactNode;
}) {
	return (
		<Link to={to} className={styles.row}>
			{icon}
			<span className={styles.texts}>
				<span className={styles.title}>{title}</span>
				{subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
			</span>
			{end}
			<ChevronRight className={styles.chevron} size={18} aria-hidden />
		</Link>
	);
}
