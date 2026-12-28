import type { JSX } from "@solidjs/web";
import { children, omit } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { X } from "~/components/icons/lucide";
import styles from "./SideNav.module.css";

export function SideNav(
	props: {
		children: JSX.Element;
		class?: string;
		footer?: JSX.Element;
		top?: JSX.Element;
		topClass?: string;
		/** at the right end of the top strip, e.g. the button collapsing the side nav */
		topAction?: JSX.Element;
		topCentered?: boolean;
		collapsed?: boolean;
	} & Omit<JSX.HTMLAttributes<HTMLElement>, "children" | "class">,
) {
	const rest = omit(
		props,
		"children",
		"class",
		"footer",
		"top",
		"topClass",
		"topAction",
		"topCentered",
		"collapsed",
	);
	const topAction = children(() => props.topAction);

	return (
		<nav
			class={[
				styles.sideNav,
				props.class,
				{ [styles.sideNavCollapsed]: props.collapsed },
			]}
			{...rest}
		>
			<div
				class={[
					styles.sideNavTop,
					props.topClass,
					{ [styles.sideNavTopCentered]: props.topCentered },
				]}
			>
				{props.top}
				{topAction() ? (
					<div class={styles.sideNavTopAction}>{topAction()}</div>
				) : null}
			</div>
			<div class={styles.sideNavInner}>{props.children}</div>
			{props.footer}
		</nav>
	);
}

export function SideNavHeader(props: {
	children: JSX.Element;
	icon?: JSX.Element;
	showClose?: boolean;
	action?: JSX.Element;
}) {
	const icon = children(() => props.icon);
	const action = children(() => props.action);

	return (
		<header class={styles.sideNavHeader}>
			{icon() ? <div class={styles.iconContainer}>{icon()}</div> : null}
			<h2>{props.children}</h2>
			{action() ? (
				<span class={styles.sideNavHeaderAction}>{action()}</span>
			) : null}
			{props.showClose ? (
				<SendouButton
					icon={<X />}
					variant="minimal"
					slot="close"
					class={styles.sideNavHeaderClose}
				/>
			) : null}
		</header>
	);
}

export function SideNavFooter(props: { children: JSX.Element }) {
	return <div class={styles.sideNavFooter}>{props.children}</div>;
}

export function NavIconContainer(props: { children: JSX.Element }) {
	return <div class={styles.iconContainer}>{props.children}</div>;
}
