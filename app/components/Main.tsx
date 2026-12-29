import type { JSX } from "@solidjs/web";
import styles from "./Main.module.css";

export function Main(props: {
	children: JSX.Element;
	class?: string;
	halfWidth?: boolean;
	bigger?: boolean;
	/** Fills the whole content area (content stays centered at normal width) so a descendant like the bracket can grow wider than the page. */
	breakoutContainer?: boolean;
	style?: JSX.CSSProperties;
	testId?: string;
}) {
	return (
		<main
			class={[
				styles.main,
				styles.normal,
				{ [styles.narrow]: props.halfWidth, [styles.wide]: props.bigger },
				props.class,
			]}
			data-main-breakout={props.breakoutContainer ? "true" : undefined}
			data-testid={props.testId}
			style={props.style}
		>
			{props.children}
		</main>
	);
}

export { styles as mainStyles };

export const containerClassName = (width: "normal" | "wide") => {
	if (width === "wide") {
		return styles.wide;
	}

	return styles.normal;
};
