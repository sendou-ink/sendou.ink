import { Bell } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import {
	findPushSubscription,
	isPushSupported,
	subscribeToPush,
} from "~/features/notifications/core/pushSubscription";
import { logger } from "~/utils/logger";
import styles from "./HelpdeskNotificationsPrompt.module.css";

/** Asks the requester to turn on push notifications, shown only while this browser could but doesn't get them. */
export function HelpdeskNotificationsPrompt() {
	const { t } = useTranslation(["helpdesk", "common"]);
	const [isShown, setIsShown] = React.useState(false);
	const [subscribeFailed, setSubscribeFailed] = React.useState(false);

	React.useEffect(() => {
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
	}, []);

	if (!isShown) return null;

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
		<div className={styles.prompt} data-testid="helpdesk-notifications-prompt">
			<p className={styles.text}>
				<Bell size={18} aria-hidden className={styles.icon} />
				{t("helpdesk:notificationsPrompt.text")}
			</p>
			<SendouButton onClick={enable} className="w-full">
				{t("helpdesk:notificationsPrompt.enable")}
			</SendouButton>
			{subscribeFailed ? (
				<FormMessage type="error">
					{t("common:settings.notifications.subscribeFailed")}
				</FormMessage>
			) : null}
		</div>
	);
}
