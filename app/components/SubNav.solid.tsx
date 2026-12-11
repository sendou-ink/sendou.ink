// twin-of: SubNav.tsx@824352f0780b
import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { merge, omit } from "solid-js";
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
	controlled?: boolean;
	active?: boolean;
	/** `"none"` opts the link out of preloading, other values are the default behavior. */
	prefetch?: "none" | "intent" | "render" | "viewport";
	preventScrollReset?: boolean;
};

export function SubNavLink(props: SubNavLinkProps) {
	const merged = merge({ end: true }, props);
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

	// React Router resolved a search or hash only `to` against the current path
	const href = () =>
		/^[?#]/.test(props.to) ? `${location.pathname}${props.to}` : props.to;

	const isActive = () => {
		if (props.controlled) return Boolean(props.active);

		const locationPathname = location.pathname.toLowerCase();
		const toPathname =
			props.to.split(/[?#]/)[0].toLowerCase() || locationPathname;
		if (locationPathname === toPathname) return true;

		return (
			!merged.end &&
			locationPathname.startsWith(toPathname) &&
			locationPathname.charAt(toPathname.length) === "/"
		);
	};

	return (
		<a
			class={[styles.linkContainer, { [styles.active]: isActive() }]}
			href={href()}
			preload={props.prefetch === "none" ? "false" : undefined}
			noscroll={props.preventScrollReset ? "" : undefined}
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
