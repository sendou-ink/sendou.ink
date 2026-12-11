// twin-of: PagePill.tsx@360404b839f8
import type { JSX } from "@solidjs/web";
import { navIconUrl } from "~/utils/urls";
import styles from "./PagePill.module.css";
import { SiteLogoMark } from "./SiteLogoMark";

/** Inline link to a page of the site, led by the page's nav icon or the site logo when it has none */
export function PagePill(props: {
	to: string;
	navItem?: string | null;
	title?: string;
	children: JSX.Element;
}) {
	return (
		<a href={props.to} class={styles.pagePill} title={props.title}>
			{props.navItem ? (
				<img
					src={`${navIconUrl(props.navItem)}.avif`}
					width={16}
					height={16}
					alt=""
					class={styles.icon}
				/>
			) : (
				<SiteLogoMark class={`${styles.icon} ${styles.logo}`} />
			)}
			{props.children}
		</a>
	);
}
