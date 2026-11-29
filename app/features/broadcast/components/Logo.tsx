import clsx from "clsx";
import type * as React from "react";
import type { BroadcastTeam } from "../broadcast-types";
import { combineStyles } from "../broadcast-utils";
import layout from "./Logo.layout.module.css";
import look from "./Logo.module.css";

const styles = combineStyles(look, layout);

/**
 * The logo of a team (or e.g. a tournament), or without one its initial on the color of its side, or off a side on a
 * color of its own picked from its name. Themed as the `TeamLogo` stylesheet, the name custom themes know it by.
 */
export function Logo({
	of,
	className,
	"data-part": dataPart,
}: {
	of: Pick<BroadcastTeam, "name" | "logoUrl"> | null;
	className?: string;
	"data-part"?: string;
}) {
	if (of?.logoUrl) {
		return (
			<img
				className={clsx(styles.logo, className)}
				src={of.logoUrl}
				alt=""
				data-part={dataPart}
			/>
		);
	}

	return (
		<div
			className={clsx(styles.logo, styles.monogram, className)}
			style={
				of
					? ({ "--monogram-hue": hueOf(of.name) } as React.CSSProperties)
					: undefined
			}
			data-part={dataPart}
		>
			<span>{of ? Array.from(of.name.trim())[0]?.toUpperCase() : "?"}</span>
		</div>
	);
}

function hueOf(name: string) {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.codePointAt(0)!) % 360;
	}

	return hash;
}
