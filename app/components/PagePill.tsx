import clsx from "clsx";
import type * as React from "react";
import { Link } from "react-router";
import { navIconUrl } from "~/utils/urls";
import styles from "./PagePill.module.css";
import { SiteLogoMark } from "./SiteLogoMark";

/** Inline link to a page of the site, led by the page's nav icon or the site logo when it has none */
export function PagePill({
	to,
	navItem,
	title,
	children,
}: {
	to: string;
	navItem?: string | null;
	title?: string;
	children: React.ReactNode;
}) {
	return (
		<Link to={to} className={styles.pagePill} title={title}>
			{navItem ? (
				<img
					src={`${navIconUrl(navItem)}.avif`}
					width={16}
					height={16}
					alt=""
					className={styles.icon}
				/>
			) : (
				<SiteLogoMark className={clsx(styles.icon, styles.logo)} />
			)}
			{children}
		</Link>
	);
}
