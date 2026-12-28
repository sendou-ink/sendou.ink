import type { JSX } from "@solidjs/web";
import styles from "./SiteLogoMark.module.css";
import { SITE_LOGO_GEOMETRY } from "./site-logo-geometry";
import { WaveLogo } from "./WaveLogo";

/** The sendou.ink logo as its tile, sized by its font-size */
export function SiteLogoMark(props: {
	class?: string;
	style?: JSX.CSSProperties;
}) {
	return (
		<WaveLogo
			geometry={SITE_LOGO_GEOMETRY}
			isStatic
			class={[styles.logo, props.class]}
			style={props.style}
		/>
	);
}
