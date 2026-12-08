// twin-of: BottomSheet.tsx@a96f4dfc2479
import type { JSX } from "@solidjs/web";
import { children, createSignal, flush } from "solid-js";
import { X } from "~/components/icons/lucide";
import { useScrollLockWhileOpen } from "~/hooks/useScrollLock";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BottomSheet.module.css";
import { isOwnToggle } from "./Popover";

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
	/** Appear in place, e.g. when taking the place of another sheet that was open. */
	skipAnimation?: boolean;
	onToggle?: (event: ToggleEvent & { currentTarget: HTMLDivElement }) => void;
	children: JSX.Element;
}) {
	let sheet: HTMLDivElement | undefined;
	const [hasOpened, setHasOpened] = createSignal(false);
	const titleId = () => `${props.id}-title`;
	useScrollLockWhileOpen(() => sheet);

	const footer = children(() => props.footer);

	return (
		<div
			ref={sheet}
			id={props.id}
			popover="auto"
			role="dialog"
			aria-labelledby={titleId()}
			class={[styles.sheet, { [styles.noAnimation]: props.skipAnimation }]}
			onBeforeToggle={(event) => {
				if (isOwnToggle(event) && event.newState === "open") {
					setHasOpened(true);
					flush();
				}
			}}
			onToggle={(event) => props.onToggle?.(event)}
		>
			<div class={styles.panelDialog}>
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
			</div>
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
