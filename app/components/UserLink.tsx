import clsx from "clsx";
import type * as React from "react";
import { Link } from "react-router";
import type { Tables } from "~/db/tables";
import type { CommonUser } from "~/utils/kysely.server";
import { userPage } from "~/utils/urls";
import { Avatar } from "./Avatar";
import styles from "./UserLink.module.css";

type UserLinkUser = Pick<CommonUser, "id" | "username" | "avatar"> & {
	customUrl?: Tables["User"]["customUrl"];
};

type UnlinkedPlayer = { name: string | null } & {
	[K in keyof UserLinkUser]: UserLinkUser[K] | null;
};

/** Avatar + username link; result players without an account render just their name. */
export function UserLink({
	user,
	size = "xxs",
	className,
	to,
	children,
}: {
	user: UserLinkUser | UnlinkedPlayer;
	size?: React.ComponentProps<typeof Avatar>["size"];
	className?: string;
	/** Defaults to the user's page */
	to?: string;
	/** Replaces the plain username text (avatar is always rendered) */
	children?: React.ReactNode;
}) {
	if (user.username === null) {
		return <>{(user as UnlinkedPlayer).name}</>;
	}

	const linkedUser = user as UserLinkUser;

	return (
		<Link
			to={to ?? userPage(linkedUser)}
			className={clsx(styles.userLink, className)}
		>
			<Avatar user={linkedUser} size={size} />
			{children ?? (
				<span className={styles.username}>{linkedUser.username}</span>
			)}
		</Link>
	);
}
