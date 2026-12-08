// twin-of: Alert.tsx@c969f75111a0
import type { JSX } from "@solidjs/web";
import { children, Match, Switch } from "solid-js";
import { createIcon } from "~/components/icons/Icon.solid";
import { Check, ExclamationMark, X } from "~/components/icons/lucide";
import styles from "./Alert.module.css";

const InfoMark = createIcon({
	name: "info-mark",
	node: [
		["path", { d: "M12 20V10" }],
		["path", { d: "M12 4h.01" }],
	],
});

export type AlertVariation = "INFO" | "WARNING" | "ERROR" | "SUCCESS";

export function Alert(props: {
	children: JSX.Element;
	/** Button(s) shown next to the text, or under it when there is no room. Recolored to match the alert. */
	action?: JSX.Element;
	textClassName?: string;
	alertClassName?: string;
	variation?: AlertVariation;
	tiny?: boolean;
}) {
	const variation = () => props.variation ?? "INFO";
	const action = children(() => props.action);

	return (
		<div
			class={[
				styles.alert,
				props.alertClassName,
				{
					[styles.tiny]: props.tiny,
					[styles.info]: variation() === "INFO",
					[styles.warning]: variation() === "WARNING",
					[styles.error]: variation() === "ERROR",
					[styles.success]: variation() === "SUCCESS",
				},
			]}
		>
			<span class={styles.icon}>
				<Icon variation={variation()} />
			</span>
			<div class={styles.body}>
				<div class={[styles.text, props.textClassName]}>{props.children}</div>
				{action() ? <div class={styles.action}>{action()}</div> : null}
			</div>
		</div>
	);
}

function Icon(props: { variation: AlertVariation }) {
	return (
		<Switch>
			<Match when={props.variation === "INFO"}>
				<InfoMark aria-hidden="true" />
			</Match>
			<Match when={props.variation === "WARNING"}>
				<ExclamationMark aria-hidden="true" />
			</Match>
			<Match when={props.variation === "ERROR"}>
				<X aria-hidden="true" />
			</Match>
			<Match when={props.variation === "SUCCESS"}>
				<Check aria-hidden="true" />
			</Match>
		</Switch>
	);
}
