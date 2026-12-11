// twin-of: LobbyPlayer.tsx@a517644d0498
import { Avatar } from "~/components/Avatar";
import { NoteAvatar } from "~/components/NoteAvatar";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import type { CommonUser } from "~/utils/kysely.server";
import styles from "./LobbyPlayer.module.css";

/** A player's avatar and name, opening their user card. */
export function LobbyPlayer(props: {
	user: Pick<CommonUser, "id" | "avatar" | "username">;
}) {
	const cardData = useUserCardData(() => props.user.id);

	return (
		<UserCard userId={props.user.id}>
			<span class={styles.player}>
				<NoteAvatar sentiment={cardData()?.privateNote?.sentiment} size="xs">
					<Avatar user={props.user} size="xxs" />
				</NoteAvatar>
				<span class="truncate">{props.user.username}</span>
			</span>
		</UserCard>
	);
}
