import { createMemo, Show } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import type { FormMutation } from "~/form/mutation.server";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { userEditWidgetsPage } from "~/utils/urls";
import * as mutations from "../api/user-page-mutations";
import * as queries from "../api/user-page-queries";
import { widgetNameKey } from "../core/widgets/portfolio";
import type { WidgetId } from "../core/widgets/types";
import { getWidgetFormSchema } from "../core/widgets/widget-form-schemas";
import { useUserPageLayoutData, WidgetsFormContext } from "../user-page-hooks";
import { WidgetFormFields } from "./WidgetSettingsForm";

/** Edits the settings of one widget on the viewer's own profile. */
export function EditWidgetDialog(props: {
	widgetId: WidgetId;
	onClose: () => void;
}) {
	const { t } = useTranslation(["user", "common"]);
	const layoutData = useUserPageLayoutData();
	const data = createMemo(() => queries.widgetsForm());

	const storedSettings = () =>
		data().currentWidgets.find((widget) => widget.id === props.widgetId)
			?.settings ?? {};

	const saveSettings = (settings: Record<string, unknown>) =>
		mutations.saveWidgetSettings({
			id: props.widgetId,
			settings,
		} as Parameters<typeof mutations.saveWidgetSettings>[0]);

	return (
		<WidgetsFormContext value={data}>
			<Show when={data()}>
				<SendouDialog
					heading={t(widgetNameKey(props.widgetId))}
					onClose={props.onClose}
				>
					<SendouForm
						schema={getWidgetFormSchema(props.widgetId)}
						// the schema is picked by the widget at runtime, so the two can't be typed to each other
						mutation={
							saveSettings as unknown as FormMutation<Record<string, unknown>>
						}
						defaultValues={storedSettings()}
						submitButtonText={t("common:actions.save")}
						secondarySubmit={
							<LinkButton
								to={userEditWidgetsPage(layoutData().user)}
								variant="outlined"
							>
								{t("user:widgets.editAll")}
							</LinkButton>
						}
						onSuccess={props.onClose}
					>
						<WidgetFormFields widgetId={props.widgetId} />
					</SendouForm>
				</SendouDialog>
			</Show>
		</WidgetsFormContext>
	);
}
