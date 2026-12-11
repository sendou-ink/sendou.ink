// twin-of: feed.$id.tsx@02d561ac9a0b
import { useLocation, useNavigate } from "@solidjs/router";
import { createSignal } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import type { ClientChatMessage } from "~/features/chat/chat-types";
import { Chat } from "~/features/chat/components/Chat";
import { useLoaderData } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { databaseTimestampNow } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { FeedItemCard } from "../components/FeedItemCard";
import { feedItemActionSchema } from "../feed-schemas";
import { feedSearchParams } from "../feed-search-params";
import type { FeedItemPageState } from "../feed-urls";
import type { loader } from "../loaders/feed.$id.server";
import styles from "./feed.$id.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["art", "builds", "gear", "trophies"],
};

export default function FeedItemPage() {
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const location = useLocation();
	const navigate = useNavigate();
	const { submit } = useActionSubmit(feedItemActionSchema);
	const isFromFeed = () =>
		Boolean((location.state as FeedItemPageState | null)?.fromFeed);
	const [sent, setSent] = createSignal<ClientChatMessage[]>([]);

	const comments = (): ClientChatMessage[] => {
		const savedPublicIds = new Set(
			data.comments.map((comment) => comment.publicId),
		);

		return [
			...data.comments,
			...sent().filter((comment) => !savedPublicIds.has(comment.publicId)),
		];
	};

	const backTo = () =>
		feedSearchParams.href("/", {
			viewAs: data.viewAs,
			test: data.mode === "TEST",
		});

	const sendComment = (comment: { publicId: string; contents: string }) => {
		const currentUser = user();
		if (!currentUser) return;

		setSent((previous) => [
			...previous,
			{
				...comment,
				id: 0,
				roomId: 0,
				authorUserId: currentUser.id,
				type: null,
				createdAt: databaseTimestampNow(),
				author: {
					id: currentUser.id,
					username: currentUser.username,
					customUrl: currentUser.customUrl ?? null,
					avatar: currentUser.avatar ?? null,
					pronouns: null,
					chatNameHue: null,
				},
				pending: true,
			},
		]);
		submit("COMMENT", comment);
	};

	return (
		<Main class={styles.page}>
			<div class={styles.thread}>
				<FeedItemCard
					item={data.item}
					now={data.now}
					interactions={{
						commentCount: comments().length,
						reactionCount: data.reactionCount,
						isReacted: data.isReacted,
						shareToken: data.shareToken,
					}}
					sharerId={data.sharedBy ?? data.viewAs ?? user()?.id ?? 0}
					headerAction={
						<BackLink
							to={backTo()}
							class={styles.back}
							onClick={(event) => {
								if (!isFromFeed()) return;

								// a history back restores the feed's scroll position
								event.preventDefault();
								navigate(-1);
							}}
						/>
					}
				/>
				<section aria-label="Comments">
					{comments().length === 0 ? (
						<p class={styles.empty}>No comments yet. Say something nice!</p>
					) : null}
					<Chat
						messages={comments()}
						onSend={sendComment}
						readOnly={!user()}
						messagesContainerClassName={
							comments().length === 0 ? styles.logEmpty : styles.log
						}
					/>
				</section>
			</div>
		</Main>
	);
}
