import { createSignal, For, onFlush, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouPopover } from "~/components/elements/Popover";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { Image } from "~/components/Image";
import { User } from "~/components/icons/lucide";
import type { LoggedInUser } from "~/features/auth/core/user";
import { useUser } from "~/features/auth/core/user";
import { userPageNavItems } from "~/features/user-page/user-page-nav";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { navIconUrl, userPage } from "~/utils/urls";
import { useOwnPresenceChoice } from "../presence-hooks";
import { OwnPresencePicker } from "./OwnPresencePicker";
import styles from "./OwnPresencePopover.module.css";

/**
 * The logged in user's avatar with their own status dot, opening a popover to pick their status
 * (Free to play / Online) with links to their profile and its sub pages.
 */
export function OwnPresencePopover(props: { triggerClassName?: string }) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const isStaff = useHasRole("STAFF");
	const [isOpen, setIsOpen] = createSignal(false);
	const ownPresence = useOwnPresenceChoice();

	const quickLinks = (loggedInUser: LoggedInUser) =>
		userPageNavItems({
			user: loggedInUser,
			t,
			isOwnPage: true,
			isStaff: isStaff(),
			hasResults: loggedInUser.hasResults,
		}).filter((item) => item.isVisible);

	// on its own, so the popover closes at once instead of when the navigation lands
	const close = () => onFlush(() => setIsOpen(false));

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<SendouPopover
					isOpen={isOpen()}
					onOpenChange={setIsOpen}
					placement="top"
					popoverClassName={styles.popover}
					trigger={
						<WithTriggerProps>
							{(trigger) => (
								<button
									type="button"
									class={props.triggerClassName}
									data-open={isOpen() ? "true" : undefined}
									data-testid="own-presence-button"
									{...trigger}
								>
									<Avatar
										user={loggedInUser()}
										size="xs"
										status={ownPresence.status()}
									/>
									<span class="truncate">{loggedInUser().username}</span>
								</button>
							)}
						</WithTriggerProps>
					}
				>
					<OwnPresencePicker
						choice={ownPresence.choice()}
						onPick={ownPresence.pickChoice}
					/>
					<hr class={styles.divider} />
					<a
						href={userPage(loggedInUser())}
						class={styles.profileLink}
						onClick={close}
					>
						<User aria-hidden="true" />
						{t("common:presence.viewProfile")}
					</a>
					<hr class={styles.divider} />
					<nav
						class={styles.quickLinks}
						aria-label={t("common:presence.quickLinks")}
					>
						<For each={quickLinks(loggedInUser())} keyed={(item) => item.to}>
							{(item) => (
								<a
									href={item().to}
									class={styles.quickLink}
									aria-label={item().label}
									title={item().label}
									data-testid={`own-${item().testId}`}
									onClick={close}
								>
									<Image
										path={navIconUrl(item().iconName)}
										width={24}
										height={24}
										alt=""
									/>
								</a>
							)}
						</For>
					</nav>
				</SendouPopover>
			)}
		</Show>
	);
}
