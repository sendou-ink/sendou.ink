import { ListOrdered } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import type { CastAccount } from "~/db/tables-json";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import type { StreamQueueLoaderData } from "../loaders/to.$id.stream-queue.server";
import { tournamentStreamQueueRoute } from "../tournament-stream-queue-urls";
import styles from "./StreamQueueDialog.module.css";
import { StreamQueueManager } from "./StreamQueues";

/** Button opening the channel's stream queue, with the matches to add to it, in a dialog. */
export function StreamQueueDialog({
	channel,
	children,
}: {
	channel: Pick<CastAccount, "platform" | "account">;
	/** The button's label. */
	children: React.ReactNode;
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<SendouDialog
			heading={t("tournament:streamQueue.title")}
			className={styles.dialog}
			showCloseButton
			lazy
			trigger={
				<SendouButton
					size="small"
					variant="minimal"
					icon={<ListOrdered />}
					className={styles.trigger}
					testId="stream-queue-button"
				>
					<span className={styles.triggerLabel}>{children}</span>
				</SendouButton>
			}
		>
			<StreamQueueDialogContent channel={channel} />
		</SendouDialog>
	);
}

/** Fetched as the dialog opens and followed live while it is open. */
function StreamQueueDialogContent({
	channel,
}: {
	channel: Pick<CastAccount, "platform" | "account">;
}) {
	const { t } = useTranslation(["common"]);
	const tournament = useTournament();
	const fetcher = useFetcher<StreamQueueLoaderData>();

	const loadedRef = React.useRef(false);
	React.useEffect(() => {
		if (loadedRef.current) return;
		loadedRef.current = true;
		fetcher.load(tournamentStreamQueueRoute(tournament.ctx.id));
	}, [fetcher.load, tournament.ctx.id]);

	if (!fetcher.data) {
		return <p className={styles.loading}>{t("common:actions.loading")}</p>;
	}

	return (
		<StreamQueueManager
			channels={fetcher.data.channels.filter((candidate) =>
				LiveStream.isSameAccount(candidate, channel),
			)}
			upcoming={fetcher.data.upcoming}
			now={fetcher.data.now}
			topics={fetcher.data.topics}
		/>
	);
}
