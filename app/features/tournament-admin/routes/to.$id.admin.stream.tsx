import { useLoaderData } from "react-router";
import type { CastAccount } from "~/db/tables-json";
import { useLiveRevalidation } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import {
	StreamQueues,
	UpcomingMatches,
} from "~/features/tournament-stream-queue/components/StreamQueues";
import { SendouForm } from "~/form/SendouForm";
import { youtubeUrl } from "~/utils/urls";
import type { TournamentAdminStreamLoaderData } from "../loaders/to.$id.admin.stream.server";
import { adminStreamFormSchema } from "../tournament-admin-staff-schemas";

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
					<UpcomingMatches matches={data.upcoming} channels={data.channels} />
				</>
			) : null}
			{data.canEditChannels ? <ChannelsForm /> : null}
		</div>
	);
}

function TopicSubscription({ topic }: { topic: string }) {
	useEventsTopic(topic);

	return null;
}

function ChannelsForm() {
	const tournament = useTournament();

	return (
		<SendouForm
			schema={adminStreamFormSchema}
			fullWidth
			submitButtonTestId="save-cast-accounts-button"
			defaultValues={{
				castAccounts: (tournament.ctx.castAccounts ?? []).map(castAccountInput),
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
