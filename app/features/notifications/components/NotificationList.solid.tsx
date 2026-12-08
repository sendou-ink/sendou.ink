// twin-of: NotificationList.tsx@74c12c8efc4b
import type { JSX } from "@solidjs/web";
import { formatDistance } from "date-fns";
import { For } from "solid-js";
import { Image } from "~/components/Image";
import { useUser } from "~/features/auth/core/user";
import {
	notificationLink,
	notificationMeta,
	notificationNavIcon,
} from "~/features/notifications/notifications-utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { navIconUrl } from "~/utils/urls";
import type { NotificationsData } from "../NotificationsProvider";
import styles from "./NotificationList.module.css";

type LoaderNotification = NonNullable<NotificationsData>[number];

export function NotificationsList(props: {
	notifications: LoaderNotification[];
	unseenIds: Set<number>;
}) {
	return (
		<div>
			<For each={props.notifications} keyed={(notification) => notification.id}>
				{(notification, i) => (
					<>
						<NotificationItem
							notification={{
								...notification(),
								seen: Number(!props.unseenIds.has(notification().id)),
							}}
						/>
						{i() !== props.notifications.length - 1 ? (
							<NotificationItemDivider />
						) : null}
					</>
				)}
			</For>
		</div>
	);
}

function NotificationItem(props: { notification: LoaderNotification }) {
	const { t } = useTranslation(["common"]);
	const user = useUser();

	return (
		<a
			href={notificationLink(props.notification, user())}
			class={styles.item}
			data-testid="notification-item"
		>
			<NotificationImage notification={props.notification}>
				{!props.notification.seen ? (
					<div class={styles.unseenDot} data-testid="notification-unseen-dot" />
				) : null}
			</NotificationImage>
			<div class={styles.itemHeader}>
				{t(
					`common:notifications.text.${props.notification.type}`,
					notificationMeta(props.notification) ?? {},
				)}
			</div>
			<div class={styles.timestamp}>
				{formatDistance(
					databaseTimestampToDate(props.notification.createdAt),
					new Date(),
					{
						addSuffix: true,
					},
				)}
			</div>
		</a>
	);
}

function NotificationItemDivider() {
	return <hr class={styles.itemDivider} />;
}

function NotificationImage(props: {
	notification: LoaderNotification;
	children: JSX.Element;
}) {
	return (
		<>
			{props.notification.pictureUrl ? (
				<div class={styles.imageContainer}>
					{props.children}
					<img
						src={props.notification.pictureUrl}
						alt="Notification"
						class={styles.itemImage}
						width={124}
						height={124}
					/>
				</div>
			) : (
				<div class={styles.imageContainer}>
					{props.children}
					<Image
						path={navIconUrl(notificationNavIcon(props.notification.type))}
						width={24}
						height={24}
						alt=""
					/>
				</div>
			)}
		</>
	);
}
