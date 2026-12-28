import type { JSX } from "@solidjs/web";
import { children, createSignal, flush } from "solid-js";
import { X } from "~/components/icons/lucide";
import { useScrollLockWhileOpen } from "~/hooks/useScrollLock";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BottomSheet.module.css";
import { isOwnToggle } from "./Popover";

type SheetToggleHandler = (
	event: ToggleEvent & { currentTarget: HTMLDivElement },
) => void;

/**
 * Panel sliding up from the bottom of the screen, above the mobile tab bar so the bar stays usable.
 * A native `popover="auto"` opened by a button with `popovertarget={id}`: opening another one (e.g. a
 * tab bar panel) closes it, as do Escape and clicks outside. The content mounts on first open.
 */
export function SendouBottomSheet(props: {
	id: string;
	title: string;
	icon: JSX.Element;
	/** Rendered after the title, before the close button. */
	headerActions?: JSX.Element;
	/** Pinned under the scrolling content. */
	footer?: JSX.Element;
	/** Appear in place instead of sliding up. */
	skipAnimation?: boolean;
	onToggle?: SheetToggleHandler;
	children: JSX.Element;
}) {
	let sheet: HTMLDivElement | undefined;
	const [hasOpened, setHasOpened] = createSignal(false);
	const titleId = () => `${props.id}-title`;
	useScrollLockWhileOpen(() => sheet);

	const footer = children(() => props.footer);

	return (
		<SendouBottomSheetFrame
			ref={(element) => {
				sheet = element;
			}}
			id={props.id}
			aria-labelledby={titleId()}
			skipAnimation={props.skipAnimation}
			onBeforeToggle={(event) => {
				if (isOwnToggle(event) && event.newState === "open") {
					setHasOpened(true);
					flush();
				}
			}}
			onToggle={props.onToggle}
		>
			<header class={styles.header}>
				<div class={styles.icon}>{props.icon}</div>
				<h2 id={titleId()} class={styles.title}>
					{props.title}
				</h2>
				<div class={styles.headerActions}>{props.headerActions}</div>
				<SendouBottomSheetCloseButton sheetId={props.id} />
			</header>
			<div class={styles.content}>{hasOpened() ? props.children : null}</div>
			{footer() ? <div class={styles.footer}>{footer()}</div> : null}
		</SendouBottomSheetFrame>
	);
}

/** The sheet's box alone, for a panel bringing its own header and deciding itself when its content mounts. */
export function SendouBottomSheetFrame(props: {
	ref?: (element: HTMLDivElement) => void;
	id: string;
	"aria-label"?: string;
	"aria-labelledby"?: string;
	class?: string;
	skipAnimation?: boolean;
	onBeforeToggle?: SheetToggleHandler;
	onToggle?: SheetToggleHandler;
	onTouchEnd?: (event: TouchEvent) => void;
	children: JSX.Element;
}) {
	return (
		<div
			ref={props.ref}
			id={props.id}
			popover="auto"
			role="dialog"
			aria-label={props["aria-label"]}
			aria-labelledby={props["aria-labelledby"]}
			class={[
				styles.sheet,
				{ [styles.noAnimation]: props.skipAnimation },
				props.class,
			]}
			onBeforeToggle={(event) => props.onBeforeToggle?.(event)}
			onToggle={(event) => props.onToggle?.(event)}
			onTouchEnd={(event) => props.onTouchEnd?.(event)}
		>
			{/* part of the sheet, as the browser's own light dismiss lets the tap through to the page under it */}
			<button
				type="button"
				class={styles.scrim}
				popovertarget={props.id}
				popovertargetaction="hide"
				tabindex={-1}
				aria-hidden="true"
			/>
			<div class={styles.panelDialog}>{props.children}</div>
		</div>
	);
}

/** Closes the popover `sheetId` names, works before hydration too. */
export function SendouBottomSheetCloseButton(props: { sheetId: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<button
			type="button"
			class={styles.closeButton}
			popovertarget={props.sheetId}
			popovertargetaction="hide"
			aria-label={t("common:actions.close")}
		>
			<X size={18} />
		</button>
	);
}
