// twin-of: MutualFriends.tsx@99c36ad5d497
import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { UserLink } from "~/components/UserLink";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { truncateWithOverflow } from "~/utils/arrays";
import type { CommonUser } from "~/utils/kysely.server";
import styles from "./MutualFriends.module.css";

const MAX_VISIBLE_AVATARS = 5;

export function MutualFriends(props: {
	mutualFriends: Array<CommonUser>;
	/** Static avatar stack without the popover, e.g. on the user card. */
	withoutPopover?: boolean;
}) {
	return (
		<>
			{props.mutualFriends.length === 0 ? null : props.withoutPopover ? (
				<div class={styles.trigger}>
					<AvatarStack mutualFriends={props.mutualFriends} />
				</div>
			) : (
				<div>
					<SendouPopover
						trigger={
							<SendouButton variant="minimal" size="small">
								<div class={styles.trigger}>
									<AvatarStack mutualFriends={props.mutualFriends} />
								</div>
							</SendouButton>
						}
					>
						<div class={styles.list}>
							<For each={props.mutualFriends}>
								{(friend) => (
									<UserLink user={friend} class={styles.friendLink} />
								)}
							</For>
						</div>
					</SendouPopover>
				</div>
			)}
		</>
	);
}

function AvatarStack(props: { mutualFriends: Array<CommonUser> }) {
	const { t } = useTranslation(["user"]);

	const truncated = () =>
		truncateWithOverflow(props.mutualFriends, MAX_VISIBLE_AVATARS);

	return (
		<>
			<div class={styles.avatarStack}>
				<For each={truncated().shown}>
					{(friend) => (
						<Avatar user={friend} size="xxs" class={styles.stackedAvatar} />
					)}
				</For>
			</div>
			{truncated().hiddenCount > 0 ? (
				<span class={styles.overflow}>+{truncated().hiddenCount}</span>
			) : null}
			<span>
				{t("user:mutualFriends.count", {
					count: props.mutualFriends.length,
				})}
			</span>
		</>
	);
}
