import { User } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { SendouPopover } from "~/components/elements/Popover";
import { Image } from "~/components/Image";
import { useUser } from "~/features/auth/core/user";
import { userPageNavItems } from "~/features/user-page/user-page-nav";
import { useHasRole } from "~/modules/permissions/hooks";
import { navIconUrl, userPage } from "~/utils/urls";
import { useOwnPresenceChoice } from "../presence-hooks";
import { OwnPresencePicker } from "./OwnPresencePicker";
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
	const { choice, status, pickChoice } = useOwnPresenceChoice();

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
					<Avatar user={user} size="xs" status={status} />
					<span className="truncate">{user.username}</span>
				</button>
			}
		>
			<OwnPresencePicker choice={choice} onPick={pickChoice} />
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
