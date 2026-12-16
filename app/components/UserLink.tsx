import type { JSX } from "@solidjs/web";
import { type ComponentProps, children } from "solid-js";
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
export function UserLink(props: {
	user: UserLinkUser | UnlinkedPlayer;
	size?: ComponentProps<typeof Avatar>["size"];
	class?: string;
	/** Defaults to the user's page */
	to?: string;
	/** Replaces the plain username text (avatar is always rendered) */
	children?: JSX.Element;
}) {
	const content = children(() => props.children);
	const linkedUser = () => props.user as UserLinkUser;

	return (
		<>
			{props.user.username === null ? (
				(props.user as UnlinkedPlayer).name
			) : (
				<a
					href={props.to ?? userPage(linkedUser())}
					class={[styles.userLink, props.class]}
				>
					<Avatar user={linkedUser()} size={props.size ?? "xxs"} />
					{content() ?? (
						<span class={styles.username}>{linkedUser().username}</span>
					)}
				</a>
			)}
		</>
	);
}
