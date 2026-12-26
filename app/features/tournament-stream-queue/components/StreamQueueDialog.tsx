import type { JSX } from "@solidjs/web";
import { Loading } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { ListOrdered } from "~/components/icons/lucide";
import { Placeholder } from "~/components/Placeholder";
import type { CastAccount } from "~/db/tables-json";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as queries from "../api/tournament-stream-queue-queries";
import styles from "./StreamQueueDialog.module.css";
import { StreamQueueManager } from "./StreamQueues";

/** Button opening the channel's stream queue, with the matches to add to it, in a dialog. */
export function StreamQueueDialog(props: {
	channel: Pick<CastAccount, "platform" | "account">;
	/** The button's label. */
	children: JSX.Element;
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<SendouDialog
			heading={t("tournament:streamQueue.title")}
			class={styles.dialog}
			showCloseButton
			lazy
			trigger={
				<SendouButton
					size="small"
					variant="minimal"
					icon={<ListOrdered />}
					class={styles.trigger}
					testId="stream-queue-button"
				>
					<span class={styles.triggerLabel}>{props.children}</span>
				</SendouButton>
			}
		>
			<StreamQueueDialogContent channel={props.channel} />
		</SendouDialog>
	);
}

/** Read as the dialog opens and followed live while it is open. */
function StreamQueueDialogContent(props: {
	channel: Pick<CastAccount, "platform" | "account">;
}) {
	return (
		<Loading fallback={<Placeholder />}>
			<StreamQueueDialogBoard channel={props.channel} />
		</Loading>
	);
}

function StreamQueueDialogBoard(props: {
	channel: Pick<CastAccount, "platform" | "account">;
}) {
	const tournament = useTournament();
	const data = createLiveData(queries.streamQueueBoard, () => [
		String(tournament().ctx.id),
	]);

	useLiveQueries([queries.streamQueueBoard.key]);

	return (
		<StreamQueueManager
			channels={data().channels.filter((candidate) =>
				LiveStream.isSameAccount(candidate, props.channel),
			)}
			upcoming={data().upcoming}
			now={data().now}
			topics={data().topics}
		/>
	);
}
