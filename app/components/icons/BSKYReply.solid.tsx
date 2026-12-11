// twin-of: BSKYReply.tsx@52b8d4b92140
import clsx from "clsx";
import { useIconClass } from "./Icon.solid";

export function BSKYReplyIcon(props: { class?: string }) {
	const iconClass = useIconClass();

	return (
		<svg
			fill="none"
			width="18"
			viewBox="0 0 24 24"
			height="18"
			class={clsx(props.class, iconClass()) || undefined}
		>
			<path
				fill="currentColor"
				fill-rule="evenodd"
				clip-rule="evenodd"
				d="M2.002 6a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H12.28l-4.762 2.858A1 1 0 0 1 6.002 21v-2h-1a3 3 0 0 1-3-3V6Zm3-1a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h2a1 1 0 0 1 1 1v1.234l3.486-2.092a1 1 0 0 1 .514-.142h7a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-14Z"
			/>
		</svg>
	);
}
