import { createSignal, onSettled } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Bell } from "~/components/icons/lucide";
import {
	findPushSubscription,
	isPushSupported,
	subscribeToPush,
} from "~/features/notifications/core/pushSubscription";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { logger } from "~/utils/logger";
import styles from "./HelpdeskNotificationsPrompt.module.css";

/** Asks the requester to turn on push notifications, shown only while this browser could but doesn't get them. */
export function HelpdeskNotificationsPrompt() {
	const { t } = useTranslation(["helpdesk", "common"]);
	const [isShown, setIsShown] = createSignal(false);
	const [subscribeFailed, setSubscribeFailed] = createSignal(false);

	onSettled(() => {
		if (!isPushSupported() || Notification.permission === "denied") return;
		if (Notification.permission === "default") {
			setIsShown(true);
			return;
		}

		let cancelled = false;
		findPushSubscription().then((subscription) => {
			if (!cancelled) setIsShown(!subscription);
		});
		return () => {
			cancelled = true;
		};
	});

	async function enable() {
		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			setIsShown(false);
			return;
		}

		try {
			await subscribeToPush();
			setIsShown(false);
		} catch (err) {
			logger.error("Failed to enable push notifications", err);
			setSubscribeFailed(true);
		}
	}

	return (
		<>
			{isShown() ? (
				<div class={styles.prompt} data-testid="helpdesk-notifications-prompt">
					<p class={styles.text}>
						<Bell size={18} aria-hidden="true" class={styles.icon} />
						{t("helpdesk:notificationsPrompt.text")}
					</p>
					<SendouButton onClick={enable} class="w-full">
						{t("helpdesk:notificationsPrompt.enable")}
					</SendouButton>
					{subscribeFailed() ? (
						<FormMessage type="error">
							{t("common:settings.notifications.subscribeFailed")}
						</FormMessage>
					) : null}
				</div>
			) : null}
		</>
	);
}
