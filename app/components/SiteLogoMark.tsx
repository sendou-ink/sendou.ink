import clsx from "clsx";
import type * as React from "react";
import styles from "./SiteLogoMark.module.css";
import { SITE_LOGO_GEOMETRY } from "./site-logo-geometry";
import { WaveLogo } from "./WaveLogo";

/** The sendou.ink logo as its tile, sized by its font-size */
export function SiteLogoMark({
	className,
	style,
}: {
	className?: string;
	style?: React.CSSProperties;
}) {
	return (
		<WaveLogo
			geometry={SITE_LOGO_GEOMETRY}
			isStatic
			className={clsx(styles.logo, className)}
			style={style}
		/>
	);
}
