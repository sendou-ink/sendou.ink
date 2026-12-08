// twin-of: Dialog.tsx@42d3922398ae
import { useNavigate } from "@solidjs/router";
import { type JSX, Portal } from "@solidjs/web";
import clsx from "clsx";
import {
	children,
	createSignal,
	createUniqueId,
	For,
	flush,
	merge,
	onSettled,
	Show,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { X } from "~/components/icons/lucide";
import { useHydrated } from "~/hooks/useHydrated";
import { useScrollLockWhileOpen } from "~/hooks/useScrollLock";
import styles from "./Dialog.module.css";
import { createTrigger, TriggerContext } from "./Trigger.solid";

interface DialogElementProps {
	id?: string;
	class?: string;
	/** The standard dialog backdrop: dimmed and blurred page behind. */
	blurredBackdrop?: boolean;
	isDismissable?: boolean;
	onClose?: () => void;
	/** Escape and outside clicks call this instead of closing, the caller closes by unmounting. */
	onCloseRequest?: () => void;
	"aria-label"?: string;
	"aria-labelledby"?: string;
	children: JSX.Element;
	ref?: (dialog: HTMLDialogElement) => void;
}

/**
 * Unstyled native `<dialog>` shell: shows itself modally on mount, closes on
 * Escape (and outside clicks when `isDismissable`) and reports every close
 * through `onClose`. The caller owns visibility by mounting/unmounting it.
 * Focus lands on the dialog itself rather than its first control, and goes
 * back to where it was when the dialog unmounts.
 *
 * Portaled to `<body>` so a dialog holding a form can be rendered from inside
 * another form without nesting the `<form>` elements. Renders nothing on the
 * server.
 */
export function SendouModal(props: DialogElementProps) {
	const hydrated = useHydrated();
	let dialog: HTMLDialogElement | undefined;
	let focusedBeforeOpen: Element | null = null;

	// closing natively returns the focus but unmounting an open dialog drops it on <body>
	onSettled(() => () => {
		const unmountedDialog = dialog;
		const returnFocusTo = focusedBeforeOpen;
		queueMicrotask(() => {
			if (unmountedDialog?.isConnected) return;
			if (document.activeElement && document.activeElement !== document.body) {
				return;
			}
			if (returnFocusTo instanceof HTMLElement) {
				returnFocusTo.focus();
			}
		});
	});

	return (
		<Show when={hydrated()}>
			<Portal mount={document.body}>
				<DialogElement
					{...props}
					ref={(element) => {
						dialog = element;
						props.ref?.(element);
					}}
					onMounted={(element) => {
						if (element.open) return;
						focusedBeforeOpen = document.activeElement;
						element.showModal();
						element.focus();
					}}
				/>
			</Portal>
		</Show>
	);
}

function DialogElement(
	props: DialogElementProps & {
		/** Runs once the dialog is in the document, before its scroll lock looks whether it is open. */
		onMounted?: (dialog: HTMLDialogElement) => void;
	},
) {
	let dialog: HTMLDialogElement | undefined;
	let pressStartedOnBackdrop = false;

	onSettled(() => {
		if (dialog) props.onMounted?.(dialog);
	});
	useScrollLockWhileOpen(() => dialog);

	return (
		<dialog
			ref={(element) => {
				dialog = element;
				props.ref?.(element);
			}}
			id={props.id}
			class={[props.class, { [styles.blurredBackdrop]: props.blurredBackdrop }]}
			aria-label={props["aria-label"]}
			aria-labelledby={props["aria-labelledby"]}
			// the JSX types forbid it on <dialog>, React rendered it
			{...({ tabindex: -1 } as object)}
			closedby="closerequest"
			onClose={() => props.onClose?.()}
			onCancel={(event) => {
				if (!props.onCloseRequest) return;
				event.preventDefault();
				props.onCloseRequest();
			}}
			// a portal doesn't stop events from bubbling to an outer form
			onSubmit={(event) => event.stopPropagation()}
			// Native `closedby` closes on pointer up so the click can land on stuff like buttons underneath the backdrop
			// We just roll our own click handler here because that can't "leak" through
			onPointerDown={(event) => {
				if (!props.isDismissable) return;
				pressStartedOnBackdrop = isOnBackdrop(event);
			}}
			onClick={(event) => {
				if (!props.isDismissable) return;
				if (pressStartedOnBackdrop && isOnBackdrop(event)) {
					if (props.onCloseRequest) {
						props.onCloseRequest();
					} else {
						event.currentTarget.close();
					}
				}
			}}
		>
			<InitialFocusSink />
			{props.children}
		</dialog>
	);
}

// Opening natively focuses the first control (Chromium ignores `autofocus` on the dialog itself),
// and then moving focus to the dialog blurs it, which e.g. shows a required field's error at once
function InitialFocusSink() {
	return (
		<span
			ref={(sink) => sink.setAttribute("autofocus", "")}
			tabindex={-1}
			class={styles.initialFocusSink}
		/>
	);
}

function isOnBackdrop(
	event: MouseEvent & { currentTarget: HTMLDialogElement },
) {
	if (event.target !== event.currentTarget) return false;
	const rect = event.currentTarget.getBoundingClientRect();

	return (
		event.clientX < rect.left ||
		event.clientX > rect.right ||
		event.clientY < rect.top ||
		event.clientY > rect.bottom
	);
}

/** Invoker commands open and close the dialog natively; this guards the JS fallback for browsers without them. */
function supportsInvokerCommands() {
	return "commandForElement" in HTMLButtonElement.prototype;
}

interface SendouDialogProps {
	/**
	 * Button-like element that opens the dialog through `commandfor`. With a
	 * trigger the dialog is rendered in place, closed, so it opens even before
	 * hydration. Its content is remounted on every close.
	 */
	trigger?: JSX.Element;
	children?: JSX.Element;
	heading?: string;
	showHeading?: boolean;
	onClose?: () => void;
	/** URL to navigate to on close */
	onCloseTo?: string;
	onOpenChange?: (isOpen: boolean) => void;
	isOpen?: boolean;
	/** Closing by clicking outside the dialog. */
	isDismissable?: boolean;
	class?: string;
	"aria-label"?: string;
	/** takes over the full screen, hiding the content below */
	isFullScreen?: boolean;
	/** show the close button even without onClose */
	showCloseButton?: boolean;
	/**
	 * Trigger mode: mount the content only while open, for content that is
	 * expensive or does work on mount. Costs the pre-hydration open.
	 */
	lazy?: boolean;
}

/**
 * Dialog that is open by default without a `trigger` (or controlled via `isOpen`), or opened by
 * the given `trigger` element.
 */
export function SendouDialog(props: SendouDialogProps) {
	const dialogId = createUniqueId();
	let triggeredDialog: HTMLDialogElement | undefined;

	const trigger = createTrigger({
		attributes: { commandfor: dialogId, command: "show-modal" },
		onClick: () => {
			const dialog = document.getElementById(dialogId);
			if (!supportsInvokerCommands() && dialog instanceof HTMLDialogElement) {
				dialog.showModal();
			}
		},
		fallbackElement: () => triggeredDialog?.previousElementSibling,
	});
	const resolvedTrigger = children(() => (
		<TriggerContext value={trigger}>{props.trigger}</TriggerContext>
	));

	return (
		<Show
			when={resolvedTrigger.toArray().length > 0}
			fallback={
				<PortaledDialog
					{...props}
					dialogId={dialogId}
					isOpen={typeof props.isOpen === "boolean" ? props.isOpen : true}
				/>
			}
		>
			<TriggeredDialog
				{...props}
				dialogId={dialogId}
				trigger={resolvedTrigger()}
				dialogRef={(element) => {
					triggeredDialog = element;
				}}
			/>
		</Show>
	);
}

type DialogChromeProps = Pick<
	SendouDialogProps,
	| "heading"
	| "showHeading"
	| "class"
	| "showCloseButton"
	| "isDismissable"
	| "isFullScreen"
	| "onClose"
	| "onCloseTo"
	| "aria-label"
>;

function TriggeredDialog(
	props: DialogChromeProps & {
		dialogId: string;
		trigger: JSX.Element;
		dialogRef: (dialog: HTMLDialogElement) => void;
		lazy?: boolean;
		children?: JSX.Element;
	},
) {
	const navigate = useNavigate();
	let dialog: HTMLDialogElement | undefined;
	const [open, setOpen] = createSignal(false);
	const [contentKey, setContentKey] = createSignal(0);

	const handleClosed = () => {
		setContentKey((key) => key + 1);
		if (props.onCloseTo) {
			navigate(props.onCloseTo);
		} else {
			props.onClose?.();
		}
	};

	// opens are observed natively (also seeding from a dialog opened before hydration);
	// lazy content is committed on `beforetoggle`, which fires synchronously before the
	// dialog shows, so it is in the dialog's first painted frame rather than a frame behind it
	onSettled(() => {
		const element = dialog;
		if (!element) return;

		const handleOpened = () => {
			setOpen(true);
			element.focus();
		};
		const onBeforeToggle = (event: Event) => {
			if ((event as ToggleEvent).newState === "open") {
				setOpen(true);
				flush();
			}
		};
		const onToggle = (event: Event) => {
			if ((event as ToggleEvent).newState === "open") {
				handleOpened();
			} else {
				setOpen(false);
			}
		};
		element.addEventListener("beforetoggle", onBeforeToggle);
		element.addEventListener("toggle", onToggle);
		if (element.open) handleOpened();
		return () => {
			element.removeEventListener("beforetoggle", onBeforeToggle);
			element.removeEventListener("toggle", onToggle);
		};
	});

	return (
		<>
			{props.trigger}
			<DialogElement
				ref={(element) => {
					dialog = element;
					props.dialogRef(element);
				}}
				id={props.dialogId}
				{...dialogElementProps(props, props.dialogId, handleClosed)}
			>
				<For each={[contentKey()]}>
					{() => (
						<DialogChrome {...props} dialogId={props.dialogId}>
							{props.lazy && !open() ? null : props.children}
						</DialogChrome>
					)}
				</For>
			</DialogElement>
		</>
	);
}

function PortaledDialog(
	props: DialogChromeProps &
		Pick<SendouDialogProps, "isOpen" | "onOpenChange" | "children"> & {
			dialogId: string;
		},
) {
	const navigate = useNavigate();

	const handleClosed = () => {
		if (props.onOpenChange) {
			props.onOpenChange(false);
		} else if (props.onCloseTo) {
			navigate(props.onCloseTo);
		} else {
			props.onClose?.();
		}
	};

	// stays open until the route unmounts it, so a blocked navigation (unsaved changes) keeps it under the guard dialog
	const navigateToCloseTarget = () => {
		const closeTo = props.onCloseTo;
		return !props.onOpenChange && closeTo ? () => navigate(closeTo) : undefined;
	};

	return (
		<Show when={props.isOpen}>
			<SendouModal
				id={props.dialogId}
				{...dialogElementProps(props, props.dialogId, handleClosed)}
				onCloseRequest={navigateToCloseTarget()}
			>
				<DialogChrome
					{...props}
					dialogId={props.dialogId}
					onCloseRequest={navigateToCloseTarget()}
				>
					{props.children}
				</DialogChrome>
			</SendouModal>
		</Show>
	);
}

/** Props of the dialog element (getters, so they follow `chrome`). */
function dialogElementProps(
	chrome: DialogChromeProps,
	dialogId: string,
	onClose: () => void,
) {
	return {
		get class() {
			return clsx(chrome.class, styles.modal, {
				[styles.fullScreenModal]: chrome.isFullScreen,
			});
		},
		blurredBackdrop: true,
		get isDismissable() {
			return chrome.isDismissable;
		},
		onClose,
		get "aria-label"() {
			return chrome["aria-label"];
		},
		get "aria-labelledby"() {
			return !chrome["aria-label"] && chrome.heading
				? headingIdFor(dialogId)
				: undefined;
		},
	};
}

function headingIdFor(dialogId: string) {
	return `${dialogId}-heading`;
}

function DialogChrome(
	props: DialogChromeProps & {
		dialogId: string;
		/** The close button calls this instead of closing the dialog */
		onCloseRequest?: () => void;
		children: JSX.Element;
	},
) {
	const merged = merge({ showHeading: true }, props);

	return (
		<TriggerContext value={null}>
			<Show when={merged.showHeading} fallback={merged.children}>
				<div
					class={[
						styles.headingContainer,
						{ [styles.noHeading]: !merged.heading },
					]}
				>
					{merged.heading ? (
						<h2 id={headingIdFor(merged.dialogId)} class={styles.heading}>
							{merged.heading}
						</h2>
					) : null}
					{merged.showCloseButton || merged.onClose || merged.onCloseTo ? (
						<SendouButton
							icon={<X />}
							shape="circle"
							variant="minimal-destructive"
							class="ml-auto"
							aria-label="Close"
							commandfor={merged.onCloseRequest ? undefined : merged.dialogId}
							command={merged.onCloseRequest ? undefined : "close"}
							onClick={(event) => {
								if (merged.onCloseRequest) {
									merged.onCloseRequest();
								} else if (!supportsInvokerCommands()) {
									event.currentTarget.closest("dialog")?.close();
								}
							}}
						/>
					) : null}
				</div>
				{merged.children}
			</Show>
		</TriggerContext>
	);
}
