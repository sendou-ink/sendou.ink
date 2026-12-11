// twin-of: Badge.tsx@a83922d64ed6
import { badgeUrl } from "~/utils/urls";
import { Image } from "./Image";

export interface BadgeProps {
	badge: { displayName: string; hue?: number | null; code: string };
	onClick?: () => void;
	isAnimated: boolean;
	size: number;
}

export function Badge(props: BadgeProps) {
	const style = () =>
		props.badge.hue
			? { filter: `hue-rotate(${props.badge.hue}deg)` }
			: undefined;

	return props.isAnimated ? (
		<img
			src={badgeUrl({ code: props.badge.code, extension: "gif" })}
			alt={props.badge.displayName}
			title={props.badge.displayName}
			onClick={() => props.onClick?.()}
			width={props.size}
			height={props.size}
			style={style()}
		/>
	) : (
		<Image
			path={badgeUrl({ code: props.badge.code })}
			alt={props.badge.displayName}
			loading="lazy"
			title={props.badge.displayName}
			onClick={props.onClick}
			width={props.size}
			height={props.size}
			style={style()}
		/>
	);
}
