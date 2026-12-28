import { createEffect, createSignal, For, onSettled } from "solid-js";
import { Alert, type AlertVariation } from "~/components/Alert";
import { X } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import type { ServerToast } from "~/utils/server-toast";
import { Flipper } from "../Flipper";
import { SendouButton } from "./Button";
import styles from "./Toast.module.css";

const SUCCESS_TOAST_DURATION_MS = 5000;

interface SendouToast {
	message: string;
	variant: "error" | "success" | "info";
}

interface QueuedToast {
	key: string;
	content: SendouToast;
}

/** Plain (non-reactive) queue: toasts are only added from the browser, regions mirror it into their own signal. */
class ToastQueue {
	private toasts: QueuedToast[] = [];
	private readonly listeners = new Set<() => void>();
	private counter = 0;

	/** An error stays until closed, anything else needs a `timeout` or it piles up on the screen. */
	add(
		content: SendouToast & { variant: "error" },
		options?: { timeout?: number },
	): string;
	add(content: SendouToast, options: { timeout: number }): string;
	add(content: SendouToast, options?: { timeout?: number }) {
		const key = `toast-${++this.counter}`;
		this.update(() => {
			this.toasts = [{ key, content }, ...this.toasts];
		});
		if (options?.timeout) {
			setTimeout(() => this.close(key), options.timeout);
		}
		return key;
	}

	close(key: string) {
		if (!this.toasts.some((toast) => toast.key === key)) return;
		this.update(() => {
			this.toasts = this.toasts.filter((toast) => toast.key !== key);
		});
	}

	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	getSnapshot = () => this.toasts;

	private update(mutate: () => void) {
		mutate();
		for (const listener of this.listeners) listener();
	}
}

export const toastQueue = new ToastQueue();

/** Shows a toast the server sent, an error one until it is closed. */
export function showServerToast(toast: ServerToast) {
	if (toast.variant === "error") {
		toastQueue.add({ ...toast, variant: "error" });
		return;
	}

	toastQueue.add(toast, { timeout: SUCCESS_TOAST_DURATION_MS });
}

const ALERT_VARIATION: Record<SendouToast["variant"], AlertVariation> = {
	error: "ERROR",
	success: "SUCCESS",
	info: "INFO",
};

const FADE_DURATION_MS = 400;

export function SendouToastRegion() {
	const { t } = useTranslation(["common"]);
	const [toasts, setToasts] = createSignal<QueuedToast[]>([]);
	let region: HTMLElement | undefined;

	onSettled(() => {
		const sync = () => setToasts(toastQueue.getSnapshot());
		sync();
		return toastQueue.subscribe(sync);
	});

	createEffect(
		() => toasts().length,
		(count) => {
			if (!region) return;
			if (count > 0 && !region.matches(":popover-open")) {
				region.showPopover();
			} else if (count === 0 && region.matches(":popover-open")) {
				hideAfterAnimations(region);
			}
		},
	);

	return (
		<section
			ref={region}
			popover="manual"
			aria-label={t("common:notifications.title")}
			class={[styles.toastRegion, { hidden: IS_E2E_TEST_RUN }]}
		>
			<Flipper
				flipKey={toasts()}
				fadeDuration={FADE_DURATION_MS}
				class={styles.toastList}
			>
				<For each={toasts()}>
					{(toast) => (
						<div
							data-flip-id={toast.key}
							role={toast.content.variant === "error" ? "alert" : "status"}
							class={styles.toast}
						>
							<Alert
								variation={ALERT_VARIATION[toast.content.variant]}
								action={
									<SendouButton
										variant="minimal"
										icon={<X />}
										class={styles.closeButton}
										aria-label="Close"
										onClick={() => toastQueue.close(toast.key)}
									/>
								}
							>
								<div class={styles.title}>
									{t(`common:toasts.${toast.content.variant}`)}
								</div>
								<div>{toast.content.message}</div>
							</Alert>
						</div>
					)}
				</For>
			</Flipper>
		</section>
	);
}

function hideAfterAnimations(region: HTMLElement) {
	const animations = region
		.getAnimations({ subtree: true })
		.map((animation) => animation.finished);

	void Promise.allSettled(animations).then(() => {
		if (toastQueue.getSnapshot().length > 0) return;
		if (region.matches(":popover-open")) region.hidePopover();
	});
}
