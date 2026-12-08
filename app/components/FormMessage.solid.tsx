// twin-of: FormMessage.tsx@54562586a869
import type { JSX } from "@solidjs/web";
import styles from "./FormMessage.module.css";

export function FormMessage(props: {
	children: JSX.Element;
	type: "error" | "info";
	class?: string;
	spaced?: boolean;
	id?: string;
}) {
	return (
		<div
			id={props.id}
			class={[
				{
					[styles.info]: props.type === "info",
					[styles.error]: props.type === "error",
					[styles.noMargin]: !(props.spaced ?? true),
				},
				props.class,
			]}
		>
			{props.children}
		</div>
	);
}
