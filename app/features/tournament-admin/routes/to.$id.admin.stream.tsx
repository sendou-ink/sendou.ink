import { Pencil } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import type { CastAccount } from "~/db/tables-json";
import { useLiveRevalidation } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import {
	StreamQueues,
	UpcomingMatches,
} from "~/features/tournament-stream-queue/components/StreamQueues";
import { SendouForm } from "~/form/SendouForm";
import { youtubeUrl } from "~/utils/urls";
import type { TournamentAdminStreamLoaderData } from "../loaders/to.$id.admin.stream.server";
import { adminStreamFormSchema } from "../tournament-admin-staff-schemas";
import styles from "./to.$id.admin.stream.module.css";

export { action } from "../actions/to.$id.admin.stream.server";
export { loader } from "../loaders/to.$id.admin.stream.server";

export default function TournamentAdminStreamPage() {
	const data = useLoaderData<TournamentAdminStreamLoaderData>();

	useLiveRevalidation();

	return (
		<div className="stack xl">
			{data.topics.map((topic) => (
				<TopicSubscription key={topic} topic={topic} />
			))}
			{data.channels.length > 0 ? (
				<>
					<StreamQueues channels={data.channels} />
					<UpcomingMatches
						rounds={data.upcoming}
						channels={data.channels}
						now={data.now}
					/>
				</>
			) : null}
			{data.canEditChannels ? <Channels /> : null}
		</div>
	);
}

function TopicSubscription({ topic }: { topic: string }) {
	useEventsTopic(topic);

	return null;
}

/** The cast channels as a list once there are some, the form to edit them behind an Edit button. */
function Channels() {
	const { t } = useTranslation(["forms", "common"]);
	const tournament = useTournament();
	const castAccounts = tournament.ctx.castAccounts ?? [];
	const [isEditing, setIsEditing] = React.useState(false);

	if (castAccounts.length > 0 && !isEditing) {
		return (
			<section className={styles.channels} data-testid="cast-accounts">
				<h2 className={styles.channelsHeading}>
					{t("forms:labels.castAccounts")}
				</h2>
				<ul className={styles.channelList}>
					{castAccounts.map((castAccount) => (
						<li key={LiveStream.key(castAccount)} className={styles.channel}>
							<StreamPlatformIcon
								platform={castAccount.platform}
								className={styles.platformIcon}
							/>
							{castAccount.name}
						</li>
					))}
				</ul>
				<SendouButton
					variant="outlined"
					size="small"
					icon={<Pencil />}
					onClick={() => setIsEditing(true)}
					className={styles.editButton}
					testId="edit-cast-accounts-button"
				>
					{t("common:actions.edit")}
				</SendouButton>
			</section>
		);
	}

	return (
		<SendouForm
			schema={adminStreamFormSchema}
			fullWidth
			submitButtonTestId="save-cast-accounts-button"
			onSuccess={() => setIsEditing(false)}
			secondarySubmit={
				castAccounts.length > 0 ? (
					<SendouButton
						variant="minimal-destructive"
						onClick={() => setIsEditing(false)}
					>
						{t("common:actions.cancel")}
					</SendouButton>
				) : null
			}
			defaultValues={{
				castAccounts: castAccounts.map(castAccountInput),
			}}
		>
			{({ FormField }) => <FormField name="castAccounts" />}
		</SendouForm>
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
