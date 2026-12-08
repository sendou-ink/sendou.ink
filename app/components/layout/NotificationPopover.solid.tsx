// twin-of: NotificationPopover.tsx@9c1c73098ae0
import clsx from "clsx";
import { type Accessor, createMemo, createSignal } from "solid-js";
import { SendouPopover } from "~/components/elements/Popover";
import { Bell, ChevronRight } from "~/components/icons/lucide";
import { NotificationsList } from "~/features/notifications/components/NotificationList";
import {
	type NotificationsData,
	useNotificationsData,
} from "~/features/notifications/NotificationsProvider";
import { NOTIFICATIONS } from "~/features/notifications/notifications-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { NOTIFICATIONS_URL } from "~/utils/urls";
import {
	useMarkNotificationsAsSeen,
	useShowUnseenDot,
	useStickyUnseenIds,
} from "../../features/notifications/notifications-hooks";

import styles from "./NotificationPopover.module.css";

export type LoaderNotification = NonNullable<NotificationsData>[number];

/** The bell's notifications: `notifications`, `unseenIds` and `showUnseenDot` are accessors. */
export function useNotifications() {
	const { notifications } = useNotificationsData();

	const unseenIds = createMemo(
		() =>
			notifications()
				?.filter((notification) => !notification.seen)
				.map((notification) => notification.id) ?? [],
	);

	const showUnseenDot = useShowUnseenDot(notifications);

	return { notifications, unseenIds, showUnseenDot };
}

export function NotificationPopover(props: {
	notifications: LoaderNotification[] | undefined;
	unseenIds: number[];
	triggerClassName?: string;
}) {
	const [isOpen, setIsOpen] = createSignal(false);
	useMarkNotificationsSeenWhileOpen(() => props.unseenIds, isOpen);

	return (
		<SendouPopover
			onOpenChange={setIsOpen}
			trigger={
				<button
					type="button"
					class={props.triggerClassName}
					data-testid="notifications-button"
				>
					<Bell />
				</button>
			}
			popoverClassName={clsx(styles.popoverContainer, {
				[styles.noNotificationsContainer]: !props.notifications?.length,
			})}
		>
			<NotificationContent
				notifications={props.notifications}
				isOpen={isOpen()}
			/>
		</SendouPopover>
	);
}

const NO_IDS: number[] = [];
const NO_NOTIFICATIONS: LoaderNotification[] = [];

/** Lives outside `NotificationContent` so that the marking outlives the list unmounting on close. */
export function useMarkNotificationsSeenWhileOpen(
	unseenIds: Accessor<number[]>,
	isOpen: Accessor<boolean>,
) {
	useMarkNotificationsAsSeen(() => (isOpen() ? unseenIds() : NO_IDS));
}

/** The list of the bell popover and the mobile "You" panel, mounted only once opened. */
export function NotificationContent(props: {
	/** `undefined` until the peek fetch lands; the header & its space are held meanwhile. */
	notifications: LoaderNotification[] | undefined;
	isOpen: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const stickyUnseenIds = useStickyUnseenIds(
		() => props.notifications ?? NO_NOTIFICATIONS,
		() => props.isOpen,
	);

	return (
		<>
			<h2 class={styles.header}>
				<Bell /> {t("common:notifications.title")}
			</h2>
			<hr class={styles.divider} />
			{!props.notifications ? (
				<div class={styles.pending} />
			) : props.notifications.length === 0 ? (
				<div class={styles.noNotifications}>
					{t("common:notifications.empty")}
				</div>
			) : (
				<NotificationsList
					notifications={props.notifications}
					unseenIds={stickyUnseenIds()}
				/>
			)}
			{props.notifications?.length === NOTIFICATIONS.PEEK_COUNT ? (
				<NotificationsFooter />
			) : null}
		</>
	);
}

function NotificationsFooter() {
	const { t } = useTranslation(["common"]);

	return (
		<div>
			<hr class={styles.divider} />
			<a
				href={NOTIFICATIONS_URL}
				class={styles.viewAllLink}
				data-testid="notifications-see-all-button"
			>
				{t("common:actions.viewAll")}
				<ChevronRight size={14} />
			</a>
		</div>
	);
}
