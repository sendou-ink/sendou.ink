import { Avatar } from "~/components/Avatar";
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
				<Avatar
					user={props.user}
					size="xxs"
					sentiment={cardData()?.privateNote?.sentiment}
					withStatus
				/>
				<span class="truncate">{props.user.username}</span>
			</span>
		</UserCard>
	);
}
