import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import { isNavLinkActive } from "~/utils/nav-link";
import styles from "./SubNav.module.css";

export function SubNav(props: {
	children: JSX.Element;
	secondary?: boolean;
	class?: string;
}) {
	return (
		<div>
			<nav
				class={[
					styles.container,
					props.class,
					{ [styles.secondary]: props.secondary },
				]}
			>
				{props.children}
			</nav>
		</div>
	);
}

type SubNavLinkProps = Omit<
	JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
	"class" | "children" | "href"
> & {
	to: string;
	end?: boolean;
	children: JSX.Element;
	class?: string;
	secondary?: boolean;
	/** Switches the view of the same page, so it keeps the scroll position too. */
	controlled?: boolean;
	active?: boolean;
	/** `"none"` opts the link out of preloading, other values are the default behavior. */
	prefetch?: "none" | "intent" | "render" | "viewport";
	preventScrollReset?: boolean;
};

export function SubNavLink(props: SubNavLinkProps) {
	const rest = omit(
		props,
		"to",
		"end",
		"children",
		"class",
		"secondary",
		"controlled",
		"active",
		"prefetch",
		"preventScrollReset",
	);
	const location = useLocation();

	const href = () =>
		/^[?#]/.test(props.to) ? `${location.pathname}${props.to}` : props.to;

	const isRouteActive = () =>
		isNavLinkActive(location.pathname, props.to, props.end ?? true);
	const isActive = () =>
		props.controlled ? Boolean(props.active) : isRouteActive();

	return (
		<a
			class={[styles.linkContainer, { [styles.active]: isActive() }]}
			href={href()}
			aria-current={isRouteActive() ? "true" : undefined}
			preload={props.prefetch === "none" ? "false" : undefined}
			noscroll={(props.preventScrollReset ?? props.controlled) ? "" : undefined}
			{...rest}
		>
			<div
				class={[
					styles.link,
					props.class,
					{ [styles.linkSecondary]: props.secondary },
				]}
			>
				{props.children}
			</div>
			<div
				class={[
					styles.borderGuy,
					{ [styles.borderGuySecondary]: props.secondary },
				]}
			/>
		</a>
	);
}
