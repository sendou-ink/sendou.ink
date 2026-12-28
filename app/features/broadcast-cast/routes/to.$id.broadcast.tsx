import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { SendouSection } from "~/components/elements/Section";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import { castAccountsFormSchema } from "~/features/tournament-admin/tournament-admin-staff-schemas";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as mutations from "../api/broadcast-cast-mutations";
import * as queries from "../api/broadcast-cast-queries";

export const route = defineFileRoute("/to/:id/broadcast", {
	preload: ({ params }) => void queries.broadcastLanding(params.id),
});

export const handle: SendouRouteHandle = {
	i18n: ["broadcast"],
	showScanner: true,
};

/** Shown only while the tournament has no cast channels, otherwise its query redirects to a channel's dashboard. */
export default function TournamentBroadcastPage(
	props: RouteProps<"/to/:id/broadcast">,
) {
	// read for its redirect and its producer check, the page shows nothing of it
	const landing = createMemo(() => queries.broadcastLanding(props.params.id));
	const { t } = useTranslation(["broadcast"]);
	const tournament = useTournament();
	const user = useUser();
	const canAddChannel = () =>
		tournament().isOrganizer(user()) && !tournament().ctx.isFinalized;

	return (
		<SendouSection title={t("broadcast:title")}>
			<div class="stack md">
				<p class="text-sm">
					{t("broadcast:empty.description")}{" "}
					{tournament().ctx.isFinalized
						? null
						: canAddChannel()
							? t("broadcast:empty.getStarted")
							: t("broadcast:empty.askOrganizer")}
				</p>
				{landing() === null && canAddChannel() ? (
					<SendouForm
						schema={castAccountsFormSchema}
						mutation={mutations.addCastChannels}
						defaultValues={{
							tournamentId: tournament().ctx.id,
							castAccounts: [""],
						}}
						submitButtonText={t("broadcast:addChannel")}
						submitButtonTestId="add-cast-channel-button"
						fullWidth
					>
						{({ FormField }) => <FormField name="castAccounts" />}
					</SendouForm>
				) : null}
			</div>
		</SendouSection>
	);
}
