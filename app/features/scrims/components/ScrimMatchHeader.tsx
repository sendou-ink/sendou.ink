import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { MatchPageHeader } from "~/components/match-page/MatchPageHeader";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import * as mutations from "../api/scrim-match-mutations";
import * as Scrim from "../core/Scrim";
import { useScrimMapByMap, useScrimMatch } from "../scrims-hooks";
import { cancelScrimFormSchema } from "../scrims-schemas";

export function ScrimMatchHeader() {
	const { t } = useTranslation(["common", "scrims"]);
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();

	const allowedToCancel = useHasPermission(() => scrim().post, "CANCEL");
	const canCancel = () =>
		allowedToCancel() &&
		!scrim().post.canceled &&
		databaseTimestampToDate(scrim().post.startsAt) > new Date();

	const opponentSide = () => {
		const acceptedRequest = scrim().post.requests.find((r) => r.isAccepted);
		const viewerSide = mapByMap().viewerSide;

		return viewerSide === "ALPHA"
			? acceptedRequest
			: viewerSide === "BRAVO"
				? scrim().post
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
						<CancelScrimForm scrimPostId={scrim().post.id} />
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

function CancelScrimForm(props: { scrimPostId: number }) {
	return (
		<SendouForm
			schema={cancelScrimFormSchema}
			mutation={mutations.cancelScrim}
			defaultValues={{ scrimPostId: props.scrimPostId }}
			submitButtonTestId="cancel-scrim-submit"
		>
			{({ FormField }) => <FormField name="reason" />}
		</SendouForm>
	);
}
