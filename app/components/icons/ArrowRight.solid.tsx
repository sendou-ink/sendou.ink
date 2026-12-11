// twin-of: ArrowRight.tsx@f80f95f76d07
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { useIconClass } from "./Icon.solid";

export function ArrowRightIcon(props: {
	class?: string;
	style?: JSX.CSSProperties;
}) {
	const iconClass = useIconClass();

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			class={clsx(props.class, iconClass()) || undefined}
			style={props.style}
			viewBox="0 0 20 20"
			fill="currentColor"
		>
			<path
				fill-rule="evenodd"
				d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
				clip-rule="evenodd"
			/>
		</svg>
	);
}
