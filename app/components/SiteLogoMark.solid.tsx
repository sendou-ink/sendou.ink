// twin-of: SiteLogoMark.tsx@fca238e0454d
import type { JSX } from "@solidjs/web";
import styles from "./SiteLogoMark.module.css";

/** The "S ink" sendou.ink logo, sized by its font-size */
export function SiteLogoMark(props: {
	class?: string;
	style?: JSX.CSSProperties;
}) {
	return (
		<span class={[styles.logo, props.class]} style={props.style}>
			<span class={styles.logoS}>S</span>
			<span class={styles.logoInk}>ink</span>
		</span>
	);
}
