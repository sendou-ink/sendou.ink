import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createSignal, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import { Pencil } from "~/components/icons/lucide";
import type { CastAccount } from "~/db/tables-json";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import * as streamQueueMutations from "~/features/tournament-stream-queue/api/tournament-stream-queue-mutations";
import * as streamQueueQueries from "~/features/tournament-stream-queue/api/tournament-stream-queue-queries";
import { StreamQueueManager } from "~/features/tournament-stream-queue/components/StreamQueues";
import { upcomingMatchesSearchParams } from "~/features/tournament-stream-queue/tournament-stream-queue-search-params";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { youtubeUrl } from "~/utils/urls";
import { castAccountsFormSchema } from "../tournament-admin-staff-schemas";
import styles from "./to.$id.admin.stream.module.css";

export const route = defineFileRoute("/to/:id/admin/stream", {
	preload: ({ params }) =>
		void streamQueueQueries.tournamentAdminStream(params.id),
});

export default function TournamentAdminStreamPage(
	props: RouteProps<"/to/:id/admin/stream">,
) {
	const { t } = useTranslation(["tournament"]);
	const data = createLiveData(streamQueueQueries.tournamentAdminStream, () => [
		props.params.id,
	]);

	useLiveQueries([streamQueueQueries.tournamentAdminStream.key]);

	return (
		<div class="stack xl">
			{data().channels.length > 0 ? (
				<StreamQueueManager
					channels={data().channels}
					upcoming={data().upcoming}
					now={data().now}
					topics={data().topics}
				/>
			) : !data().canEditChannels ? (
				<Alert>{t("tournament:streamQueue.noChannels.askOrganizer")}</Alert>
			) : null}
			{data().canEditChannels ? <Channels /> : null}
		</div>
	);
}

/** The cast channels as a list once there are some, the form to edit them behind an Edit button. */
function Channels() {
	const { t } = useTranslation(["forms", "common"]);
	const tournament = useTournament();
	const castAccounts = () => tournament().ctx.castAccounts ?? [];
	const [isEditing, setIsEditing] = createSignal(false);

	return (
		<Show
			when={castAccounts().length > 0 && !isEditing()}
			fallback={
				<SendouForm
					schema={castAccountsFormSchema}
					pageSearchParams={upcomingMatchesSearchParams}
					mutation={streamQueueMutations.updateCastAccounts}
					fullWidth
					submitButtonTestId="save-cast-accounts-button"
					onSuccess={() => setIsEditing(false)}
					secondarySubmit={
						castAccounts().length > 0 ? (
							<SendouButton
								variant="minimal-destructive"
								onClick={() => setIsEditing(false)}
							>
								{t("common:actions.cancel")}
							</SendouButton>
						) : null
					}
					defaultValues={{
						tournamentId: tournament().ctx.id,
						castAccounts: castAccounts().map(castAccountInput),
					}}
				>
					{({ FormField }) => <FormField name="castAccounts" />}
				</SendouForm>
			}
		>
			<section class={styles.channels} data-testid="cast-accounts">
				<h2 class={styles.channelsHeading}>{t("forms:labels.castAccounts")}</h2>
				<ul class={styles.channelList}>
					<For each={castAccounts()} keyed={LiveStream.key}>
						{(castAccount) => (
							<li class={styles.channel}>
								<StreamPlatformIcon
									platform={castAccount().platform}
									class={styles.platformIcon}
								/>
								{castAccount().name}
							</li>
						)}
					</For>
				</ul>
				<SendouButton
					variant="outlined"
					size="small"
					icon={<Pencil />}
					onClick={() => setIsEditing(true)}
					class={styles.editButton}
					testId="edit-cast-accounts-button"
				>
					{t("common:actions.edit")}
				</SendouButton>
			</section>
		</Show>
	);
}

function castAccountInput(castAccount: CastAccount) {
	switch (castAccount.platform) {
		case "TWITCH":
			return castAccount.account;
		case "YOUTUBE":
			return youtubeUrl(castAccount.account);
	}
}
