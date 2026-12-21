import { type RouteProps, useLocation, useNavigate } from "@solidjs/router";
import { createMemo, createSignal, onFlush } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import {
	pendingAuthor,
	pendingMessage,
} from "~/features/chat/chat-pending-message";
import type { ClientChatMessage } from "~/features/chat/chat-types";
import { Chat } from "~/features/chat/components/Chat";
import { useMutation } from "~/hooks/useMutation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as mutations from "../api/feed-mutations";
import * as queries from "../api/feed-queries";
import { FeedItemCard } from "../components/FeedItemCard";
import { feedSearchParams } from "../feed-search-params";
import type { FeedItemPageState } from "../feed-urls";
import styles from "./feed.$id.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["art", "builds", "gear", "trophies"],
};

export default function FeedItemPage(props: RouteProps<"/feed/:id">) {
	const searchParams = useLocationSearchParams(feedSearchParams);
	const data = createMemo(() =>
		queries.feedItem({
			id: props.params.id,
			viewAs: searchParams().viewAs,
			sharedBy: searchParams().sharedBy,
			token: searchParams().token,
		}),
	);
	const user = useUser();
	const location = useLocation();
	const navigate = useNavigate();
	const commentOnFeedItem = useMutation(mutations.commentOnFeedItem);
	const isFromFeed = () =>
		Boolean((location.state as FeedItemPageState | null)?.fromFeed);
	const [sent, setSent] = createSignal<ClientChatMessage[]>([]);

	const comments = createMemo((): ClientChatMessage[] => {
		const savedPublicIds = new Set(
			data().comments.map((comment) => comment.publicId),
		);

		return [
			...data().comments,
			...sent().filter((comment) => !savedPublicIds.has(comment.publicId)),
		];
	});

	const backTo = () =>
		feedSearchParams.href("/", {
			viewAs: data().viewAs,
			test: data().mode === "TEST",
		});

	const sendComment = (comment: { publicId: string; contents: string }) => {
		const currentUser = user();
		if (!currentUser) return;

		// shown now, not once the comment has landed
		onFlush(() =>
			setSent((previous) => [
				...previous,
				pendingMessage({
					...comment,
					roomId: 0,
					author: pendingAuthor(currentUser),
				}),
			]),
		);
		void commentOnFeedItem({ itemId: props.params.id, ...comment });
	};

	return (
		<Main class={styles.page}>
			<div class={styles.thread}>
				<FeedItemCard
					item={data().item}
					now={data().now}
					interactions={{
						commentCount: comments().length,
						reactionCount: data().reactionCount,
						isReacted: data().isReacted,
						shareToken: data().shareToken,
					}}
					sharerId={data().sharedBy ?? data().viewAs ?? user()?.id ?? 0}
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
