import type { JSX } from "@solidjs/web";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouForm } from "~/form/SendouForm";
import * as mutations from "../api/scrim-match-mutations";
import { pickMapFormSchema } from "../scrims-schemas";

export function PickMapDialog(props: {
	scrimPostId: number;
	mapId: number;
	trigger: JSX.Element;
	heading: string;
}) {
	return (
		<SendouDialog
			heading={props.heading}
			trigger={props.trigger}
			showCloseButton
		>
			<SendouForm
				schema={pickMapFormSchema}
				mutation={mutations.pickMap}
				defaultValues={{
					mode: "SZ",
					scrimPostId: props.scrimPostId,
					mapId: props.mapId,
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="mode" />
						<FormField name="stageId" />
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}
