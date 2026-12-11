// twin-of: ScrimMatchHeader.tsx@d6ecf7066e16
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { MatchPageHeader } from "~/components/match-page/MatchPageHeader";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import * as Scrim from "../core/Scrim";
import type { loader } from "../loaders/scrims.$id.server";
import { cancelScrimFormSchema } from "../scrims-schemas";

export function ScrimMatchHeader() {
	const { t } = useTranslation(["common", "scrims"]);
	const data = useLoaderData<typeof loader>();

	const allowedToCancel = useHasPermission(() => data.post, "CANCEL");
	const canCancel = () =>
		allowedToCancel() &&
		!data.post.canceled &&
		databaseTimestampToDate(data.post.startsAt) > new Date();

	const opponentSide = () => {
		const acceptedRequest = data.post.requests.find((r) => r.isAccepted);
		const viewerSide = data.mapByMap.viewerSide;

		return viewerSide === "ALPHA"
			? acceptedRequest
			: viewerSide === "BRAVO"
				? data.post
				: acceptedRequest;
	};

	return (
		<MatchPageHeader
			subtitle={t("scrims:page.scheduledScrim")}
			topRight={
				canCancel() ? (
					<SendouDialog
						trigger={
							<SendouButton size="small" variant="minimal-destructive">
								{t("common:actions.cancel")}
							</SendouButton>
						}
						heading={t("scrims:cancelModal.scrim.title")}
						showCloseButton
					>
						<CancelScrimForm />
					</SendouDialog>
				) : undefined
			}
		>
			{opponentSide()
				? t("scrims:page.vs", {
						opponent: Scrim.sideDisplayName(opponentSide()!),
					})
				: null}
		</MatchPageHeader>
	);
}

function CancelScrimForm() {
	return (
		<SendouForm
			schema={cancelScrimFormSchema}
			submitButtonTestId="cancel-scrim-submit"
		>
			{({ FormField }) => <FormField name="reason" />}
		</SendouForm>
	);
}
