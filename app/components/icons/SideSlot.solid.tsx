// twin-of: SideSlot.tsx@67b904ceb6c3
import clsx from "clsx";
import { useIconClass } from "./Icon.solid";

export function SideSlotIcon(props: { class?: string; size?: number }) {
	const iconClass = useIconClass();

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 24 24"
			fill="currentColor"
			class={clsx(props.class, iconClass()) || undefined}
			width={props.size}
			height={props.size}
		>
			<path d="M6 21a3 3 0 0 1 -3 -3v-12a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3zm8 -16h-8a1 1 0 0 0 -1 1v12a1 1 0 0 0 1 1h8z" />
		</svg>
	);
}
