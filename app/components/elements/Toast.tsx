import clsx from "clsx";
import { X } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Alert, type AlertVariation } from "~/components/Alert";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import { Flipper } from "../Flipper";
import { SendouButton } from "./Button";
import styles from "./Toast.module.css";

interface SendouToast {
	message: string;
	variant: "error" | "success" | "info";
}

interface QueuedToast {
	key: string;
	content: SendouToast;
}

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

const ALERT_VARIATION: Record<SendouToast["variant"], AlertVariation> = {
	error: "ERROR",
	success: "SUCCESS",
	info: "INFO",
};

const EMPTY_TOASTS: QueuedToast[] = [];
const FADE_DURATION_MS = 400;

export function SendouToastRegion() {
	const { t } = useTranslation(["common"]);
	const toasts = React.useSyncExternalStore(
		toastQueue.subscribe,
		toastQueue.getSnapshot,
		() => EMPTY_TOASTS,
	);
	const regionRef = React.useRef<HTMLDivElement>(null);

	React.useEffect(() => {
		const region = regionRef.current;
		if (!region) return;
		if (toasts.length > 0 && !region.matches(":popover-open")) {
			region.showPopover();
		} else if (toasts.length === 0 && region.matches(":popover-open")) {
			hideAfterAnimations(region);
		}
	}, [toasts.length]);

	return (
		<section
			ref={regionRef}
			popover="manual"
			aria-label={t("common:notifications.title")}
			className={clsx(styles.toastRegion, { hidden: IS_E2E_TEST_RUN })}
		>
			<Flipper
				flipKey={toasts}
				fadeDuration={FADE_DURATION_MS}
				className={styles.toastList}
			>
				{toasts.map((toast) => (
					<div
						key={toast.key}
						data-flip-id={toast.key}
						role={toast.content.variant === "error" ? "alert" : "status"}
						className={styles.toast}
					>
						<Alert
							variation={ALERT_VARIATION[toast.content.variant]}
							action={
								<SendouButton
									variant="minimal"
									icon={<X />}
									className={styles.closeButton}
									aria-label="Close"
									onClick={() => toastQueue.close(toast.key)}
								/>
							}
						>
							<div className={styles.title}>
								{t(`common:toasts.${toast.content.variant}`)}
							</div>
							<div>{toast.content.message}</div>
						</Alert>
					</div>
				))}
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
