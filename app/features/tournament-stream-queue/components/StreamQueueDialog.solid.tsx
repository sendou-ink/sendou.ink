// twin-of: StreamQueueDialog.tsx@686d57a546c0
import type { JSX } from "@solidjs/web";
import { onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { ListOrdered } from "~/components/icons/lucide";
import { Placeholder } from "~/components/Placeholder";
import type { CastAccount } from "~/db/tables-json";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { useFetcher } from "~/glue/fetcher";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { StreamQueueLoaderData } from "../loaders/to.$id.stream-queue.server";
import { tournamentStreamQueueRoute } from "../tournament-stream-queue-urls";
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

/** Fetched as the dialog opens and followed live while it is open. */
function StreamQueueDialogContent(props: {
	channel: Pick<CastAccount, "platform" | "account">;
}) {
	const tournament = useTournament();
	const fetcher = useFetcher<StreamQueueLoaderData>();

	onSettled(() => {
		void fetcher.load(tournamentStreamQueueRoute(tournament().ctx.id));
	});

	return (
		<Show when={fetcher.data()} fallback={<Placeholder />}>
			{(data) => (
				<StreamQueueManager
					channels={data().channels.filter((candidate) =>
						LiveStream.isSameAccount(candidate, props.channel),
					)}
					upcoming={data().upcoming}
					now={data().now}
					topics={data().topics}
				/>
			)}
		</Show>
	);
}
