import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { Show } from "solid-js";
import styles from "./ActivityPanel.module.css";

/** Content of an `ActivityButton`'s popover. */
export function ActivityPanel(props: {
	class?: string;
	children: JSX.Element;
}) {
	return <div class={clsx(styles.panel, props.class)}>{props.children}</div>;
}

export function ActivityPanelHeader(props: {
	icon?: JSX.Element;
	title: JSX.Element;
	titleClassName?: string;
	subtitle?: JSX.Element;
	end?: JSX.Element;
}) {
	return (
		<div class={styles.header}>
			{props.icon}
			<div class={styles.titles}>
				<span class={clsx(styles.title, props.titleClassName)}>
					{props.title}
				</span>
				<Show when={props.subtitle}>
					{(subtitle) => <span class={styles.subtitle}>{subtitle()}</span>}
				</Show>
			</div>
			{props.end}
		</div>
	);
}

/** The panel's action row, separated from the content above it. */
export function ActivityPanelControls(props: {
	class?: string;
	children: JSX.Element;
}) {
	return <div class={clsx(styles.controls, props.class)}>{props.children}</div>;
}

export function ActivityPanelSection(props: {
	title: string;
	children: JSX.Element;
}) {
	return (
		<section class={styles.section}>
			<h3 class={styles.sectionTitle}>{props.title}</h3>
			{props.children}
		</section>
	);
}
