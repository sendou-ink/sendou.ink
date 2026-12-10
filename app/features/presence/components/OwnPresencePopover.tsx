import { Check, User } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouRadio, SendouRadioGroup } from "~/components/elements/Radio";
import { toastQueue } from "~/components/elements/Toast";
import { Image } from "~/components/Image";
import { NoteAvatar } from "~/components/NoteAvatar";
import { StatusDot } from "~/components/StatusDot";
import { useUser } from "~/features/auth/core/user";
import { userPageNavItems } from "~/features/user-page/user-page-nav";
import { useHasRole } from "~/modules/permissions/hooks";
import { logger } from "~/utils/logger";
import { navIconUrl, PRESENCE_CHOICE_ROUTE, userPage } from "~/utils/urls";
import { PRESENCE_CHOICES } from "../presence-constants";
import { useOwnPresence } from "../presence-hooks";
import type { PresenceChoice } from "../presence-types";
import styles from "./OwnPresencePopover.module.css";

/**
 * The logged in user's avatar with their own status dot, opening a popover to pick their status
 * (Free to play / Online) with links to their profile and its sub pages.
 */
export function OwnPresencePopover({
	triggerClassName,
}: {
	triggerClassName?: string;
}) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const isStaff = useHasRole("STAFF");
	const [isOpen, setIsOpen] = React.useState(false);
	const { choice, status, pickChoice } = useOwnChoice();

	if (!user) return null;

	const quickLinks = userPageNavItems({
		user,
		t,
		isOwnPage: true,
		isStaff,
		hasResults: user.hasResults,
	}).filter((item) => item.isVisible);

	const close = () => setIsOpen(false);

	return (
		<SendouPopover
			isOpen={isOpen}
			onOpenChange={setIsOpen}
			placement="top"
			popoverClassName={styles.popover}
			trigger={
				<button
					type="button"
					className={triggerClassName}
					data-open={isOpen || undefined}
					data-testid="own-presence-button"
				>
					<NoteAvatar status={status} size="xs">
						<Avatar user={user} size="xs" />
					</NoteAvatar>
					<span className="truncate">{user.username}</span>
				</button>
			}
		>
			<SendouRadioGroup
				value={choice}
				onChange={(value) => pickChoice(value as PresenceChoice)}
				aria-label={t("common:presence.picker")}
				className={styles.choices}
			>
				{PRESENCE_CHOICES.map((option) => (
					<SendouRadio
						key={option}
						value={option}
						className={styles.choice}
						data-testid={`presence-choice-${option}`}
					>
						<span aria-hidden className={styles.choiceDot}>
							<StatusDot status={option} size="sm" />
						</span>
						<span className={styles.choiceText}>
							<span className={styles.choiceLabel}>
								{t(`common:presence.choice.${option}`)}
							</span>
							<span className={styles.choiceHelp}>
								{t(`common:presence.choiceHelp.${option}`)}
							</span>
						</span>
						{option === choice ? (
							<Check className={styles.choiceCheck} aria-hidden />
						) : null}
					</SendouRadio>
				))}
			</SendouRadioGroup>
			<hr className={styles.divider} />
			<Link
				to={userPage(user)}
				prefetch="intent"
				className={styles.profileLink}
				onClick={close}
			>
				<User aria-hidden />
				{t("common:presence.viewProfile")}
			</Link>
			<hr className={styles.divider} />
			<nav
				className={styles.quickLinks}
				aria-label={t("common:presence.quickLinks")}
			>
				{quickLinks.map((item) => (
					<Link
						key={item.to}
						to={item.to}
						prefetch="intent"
						className={styles.quickLink}
						aria-label={item.label}
						title={item.label}
						data-testid={`own-${item.testId}`}
						onClick={close}
					>
						<Image
							path={navIconUrl(item.iconName)}
							width={24}
							height={24}
							alt=""
						/>
					</Link>
				))}
			</nav>
		</SendouPopover>
	);
}

/**
 * The user's choice and the status shown on their own dot. A picked choice shows at once and is
 * saved with a plain `fetch`, so no loader revalidates: the server then tells the change over the
 * events connection, which wins from there on.
 */
function useOwnChoice() {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const own = useOwnPresence();
	const [pending, setPending] = React.useState<{
		choice: PresenceChoice;
		ownAtPick: typeof own;
	} | null>(null);
	const [savedChoice, setSavedChoice] = React.useState<PresenceChoice | null>(
		null,
	);

	// anything the server told after the pick already includes it
	if (pending && own !== pending.ownAtPick) {
		setPending(null);
	}

	const choice =
		pending?.choice ??
		own?.choice ??
		savedChoice ??
		user?.presenceChoice ??
		"ONLINE";
	const status = pending || !own ? choice : own.status;

	const pickChoice = (next: PresenceChoice) => {
		setPending({ choice: next, ownAtPick: own });

		fetch(PRESENCE_CHOICE_ROUTE, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ choice: next }),
		})
			.then((response) => {
				if (!response.ok) throw new Error(`status ${response.status}`);
				setSavedChoice(next);
			})
			.catch((error) => {
				logger.error("Changing presence choice failed", error);
				setPending(null);
				toastQueue.add({
					message: t("common:presence.choiceFailed"),
					variant: "error",
				});
			});
	};

	return { choice, status, pickChoice };
}
