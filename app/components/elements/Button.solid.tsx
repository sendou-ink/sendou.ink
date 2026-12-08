// twin-of: Button.tsx@053e2df16219
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { children, merge, omit, Show } from "solid-js";
import { IconClassContext } from "~/components/icons/Icon.solid";
import { assertUnreachable } from "~/utils/types";
import styles from "./Button.module.css";
import { Spinner } from "./Spinner";
import { TriggerContext, useTrigger } from "./Trigger.solid";

type ButtonVariant =
	| "primary"
	| "success"
	| "destructive"
	| "outlined"
	| "outlined-success"
	| "outlined-destructive"
	| "outlined-warning"
	| "minimal"
	| "minimal-success"
	| "minimal-destructive"
	| "ghost";

type ButtonRef = ((element: HTMLButtonElement) => void) | undefined;

export interface SendouButtonProps
	extends Omit<
		JSX.ButtonHTMLAttributes<HTMLButtonElement>,
		"disabled" | "children" | "class" | "onClick" | "ref"
	> {
	class?: string;
	variant?: ButtonVariant;
	size?: "miniscule" | "small" | "medium" | "big";
	shape?: "circle" | "square";
	icon?: JSX.Element;
	children?: JSX.Element;
	testId?: string;
	isDisabled?: boolean;
	isPending?: boolean;
	onClick?: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
	ref?: ButtonRef | ButtonRef[];
}

export function SendouButton(props: SendouButtonProps) {
	const merged = merge({ type: "button" as const }, props);
	const rest = omit(
		merged,
		"children",
		"variant",
		"size",
		"shape",
		"class",
		"icon",
		"testId",
		"onClick",
		"isDisabled",
		"isPending",
		"ref",
	);
	const trigger = useTrigger();
	// a trigger's children must not see its trigger context
	const resolvedChildren = children(() =>
		trigger ? (
			<TriggerContext value={null}>{props.children}</TriggerContext>
		) : (
			props.children
		),
	);
	const hasChildren = () => hasContent(resolvedChildren.toArray());

	return (
		<button
			data-testid={props.testId}
			{...rest}
			{...(trigger?.attributes ?? {})}
			ref={(element) => {
				trigger?.ref(element);
				callRef(props.ref, element);
			}}
			disabled={props.isDisabled}
			aria-disabled={props.isPending ? "true" : undefined}
			aria-busy={props.isPending ? "true" : undefined}
			data-pending={props.isPending ? "true" : undefined}
			onClick={(event) => {
				if (props.isPending) {
					event.preventDefault();
					return;
				}
				props.onClick?.(event);
				trigger?.onClick?.(event);
			}}
			class={buttonClass({
				class: props.class,
				variant: props.variant,
				size: props.size,
				shape: props.shape,
			})}
		>
			<ButtonIcon
				icon={props.icon}
				class={iconClassName(hasChildren(), props.size)}
			/>
			{props.isPending ? (
				<span class={styles.pendingContent}>{resolvedChildren()}</span>
			) : (
				resolvedChildren()
			)}
			{props.isPending ? <Spinner class={styles.spinner} /> : null}
		</button>
	);
}

export interface LinkButtonProps {
	to: string;
	/** `"none"` opts the link out of preloading, other values are the default behavior. */
	prefetch?: "none" | "intent" | "render" | "viewport";
	preventScrollReset?: boolean;
	isExternal?: boolean;
	class?: string;
	variant?: SendouButtonProps["variant"];
	size?: SendouButtonProps["size"];
	shape?: SendouButtonProps["shape"];
	icon?: JSX.Element;
	children?: JSX.Element;
	onClick?: (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => void;
	testId?: string;
	"aria-label"?: string;
}

export function LinkButton(props: LinkButtonProps) {
	const trigger = useTrigger();
	const resolvedChildren = children(() =>
		trigger ? (
			<TriggerContext value={null}>{props.children}</TriggerContext>
		) : (
			props.children
		),
	);
	const className = () =>
		buttonClass({
			class: props.class,
			variant: props.variant,
			size: props.size,
			shape: props.shape,
		});
	const onClick = (
		event: MouseEvent & { currentTarget: HTMLAnchorElement },
	) => {
		props.onClick?.(event);
		trigger?.onClick?.(event);
	};
	const icon = () => (
		<ButtonIcon
			icon={props.icon}
			class={iconClassName(hasContent(resolvedChildren.toArray()), props.size)}
		/>
	);

	return (
		<Show
			when={props.isExternal}
			fallback={
				<a
					class={className()}
					href={props.to}
					data-testid={props.testId}
					preload={props.prefetch === "none" ? "false" : undefined}
					noscroll={props.preventScrollReset ? "" : undefined}
					aria-label={props["aria-label"]}
					{...(trigger?.attributes ?? {})}
					ref={(element) => trigger?.ref(element)}
					onClick={onClick}
				>
					{icon()}
					{resolvedChildren()}
				</a>
			}
		>
			<a
				class={className()}
				href={props.to}
				target="_blank"
				rel="noreferrer"
				onClick={onClick}
				data-testid={props.testId}
				aria-label={props["aria-label"]}
				{...(trigger?.attributes ?? {})}
				ref={(element) => trigger?.ref(element)}
			>
				{icon()}
				{resolvedChildren()}
			</a>
		</Show>
	);
}

/** The `icon` of a button, given the button's icon classes through `IconClassContext`. */
function ButtonIcon(props: { icon: JSX.Element | undefined; class: string }) {
	return (
		<IconClassContext value={() => props.class}>{props.icon}</IconClassContext>
	);
}

function buttonClass(args: {
	class?: string;
	variant?: ButtonVariant;
	size?: SendouButtonProps["size"];
	shape?: SendouButtonProps["shape"];
}) {
	const variantToClassname = (buttonVariant: ButtonVariant) => {
		switch (buttonVariant) {
			case "primary":
				// the base look, no extra class needed
				return null;
			case "success":
				return styles.success;
			case "destructive":
				return styles.destructive;
			case "outlined":
				return styles.outlined;
			case "outlined-success":
				return styles.outlinedSuccess;
			case "outlined-destructive":
				return styles.outlinedDestructive;
			case "outlined-warning":
				return styles.outlinedWarning;
			case "minimal":
				return styles.minimal;
			case "minimal-success":
				return styles.minimalSuccess;
			case "minimal-destructive":
				return styles.minimalDestructive;
			case "ghost":
				return styles.ghost;
			default:
				return assertUnreachable(buttonVariant);
		}
	};

	return [
		args.class,
		args.variant ? variantToClassname(args.variant) : null,
		styles.button,
		{
			[styles.small]: args.size === "small",
			[styles.big]: args.size === "big",
			[styles.miniscule]: args.size === "miniscule",
		},
		{
			[styles.circle]: args.shape === "circle",
			[styles.square]: args.shape === "square",
		},
	];
}

function iconClassName(hasChildren: boolean, size: SendouButtonProps["size"]) {
	return clsx(styles.buttonIcon, {
		[styles.lonely]: !hasChildren,
		[styles.buttonIconSmall]: size === "small",
		[styles.buttonIconMiniscule]: size === "miniscule",
		[styles.buttonIconBig]: size === "big",
	});
}

function hasContent(nodes: unknown[]) {
	return nodes.some(
		(node) =>
			node !== null && node !== undefined && node !== "" && node !== false,
	);
}

function callRef<T>(
	ref:
		| ((element: T) => void)
		| undefined
		| Array<((element: T) => void) | undefined>,
	element: T,
) {
	if (Array.isArray(ref)) {
		for (const callback of ref) callback?.(element);
	} else {
		ref?.(element);
	}
}

/** Button look on a plain element, for when the interactive element is elsewhere (e.g. the box inside a tab). */
export function ButtonLook(props: { class?: string; children: JSX.Element }) {
	return <div class={[styles.button, props.class]}>{props.children}</div>;
}
