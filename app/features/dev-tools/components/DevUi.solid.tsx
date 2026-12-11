// twin-of: DevUi.tsx@14b831eec94f
import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, Copy } from "~/components/icons/lucide";
import styles from "./DevUi.module.css";

/** Small status label, the site has no general purpose one. */
export function DevChip(props: {
	tone?: "neutral" | "accent" | "success" | "warning" | "error" | "info";
	title?: string;
	children: JSX.Element;
}) {
	return (
		<span
			class={[styles.chip, styles[props.tone ?? "neutral"]]}
			title={props.title}
		>
			{props.children}
		</span>
	);
}

/** Count overlaid on an app's bar icon. */
export function DevBadge(props: { count: number; tone: "warning" | "error" }) {
	return (
		<Show when={props.count !== 0}>
			<span class={[styles.badge, styles[`${props.tone}Badge`]]}>
				{props.count > 99 ? "99+" : props.count}
			</span>
		</Show>
	);
}

/** Status dot overlaid on an app's bar icon. */
export function DevStatusDot(props: {
	tone: "neutral" | "warning" | "success";
	title: string;
}) {
	return (
		<span
			class={[styles.statusDot, styles[`${props.tone}Dot`]]}
			title={props.title}
		/>
	);
}

export function CopyButton(props: { text: string; label?: string }) {
	const [isCopied, setIsCopied] = createSignal(false);
	const label = () => props.label ?? "Copy";

	return (
		<SendouButton
			variant="minimal"
			size="miniscule"
			icon={isCopied() ? <Check /> : <Copy />}
			aria-label={label()}
			title={label()}
			onClick={async () => {
				await navigator.clipboard.writeText(props.text);
				setIsCopied(true);
				window.setTimeout(() => setIsCopied(false), 1500);
			}}
		/>
	);
}

/** Opens the file in the editor through the Vite dev server's open-in-editor endpoint. */
export function OpenInEditor(props: {
	/** Path from the project root, e.g. `app/root.tsx`. */
	file: string;
	children: JSX.Element;
}) {
	return (
		<button
			type="button"
			class={styles.fileLink}
			title={`Open ${props.file} in your editor`}
			onClick={() => {
				void fetch(`/__open-in-editor?file=${encodeURIComponent(props.file)}`);
			}}
		>
			{props.children}
		</button>
	);
}

/** A `<details>` whose content only mounts while open. */
export function DevDisclosure(props: {
	summary: JSX.Element;
	children: JSX.Element;
}) {
	const [isOpen, setIsOpen] = createSignal(false);

	return (
		<details
			class={styles.disclosure}
			open={isOpen()}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary class={styles.disclosureSummary}>{props.summary}</summary>
			<Show when={isOpen()}>
				<div class={styles.disclosureContent}>{props.children}</div>
			</Show>
		</details>
	);
}
