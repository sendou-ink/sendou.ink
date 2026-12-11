// twin-of: MainSlot.tsx@2db2e572d5a2
import clsx from "clsx";
import { useIconClass } from "./Icon.solid";

export function MainSlotIcon(props: { class?: string; size?: number }) {
	const iconClass = useIconClass();

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			class={clsx(props.class, iconClass()) || undefined}
			width={props.size}
			height={props.size}
		>
			{/* Left column - filled */}
			<path
				d="M3 6a3 3 0 0 1 3 -3h7v18h-7a3 3 0 0 1 -3 -3z"
				fill="currentColor"
				stroke="none"
			/>
			{/* Right column - outlined */}
			<path
				d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-5"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
	);
}
