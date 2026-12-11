// twin-of: PickMapDialog.tsx@de44717f8add
import type { JSX } from "@solidjs/web";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouForm } from "~/form/SendouForm";
import { pickMapFormSchema } from "../scrims-schemas";

export function PickMapDialog(props: {
	trigger: JSX.Element;
	heading: string;
}) {
	return (
		<SendouDialog heading={props.heading} trigger={props.trigger}>
			<SendouForm schema={pickMapFormSchema} defaultValues={{ mode: "SZ" }}>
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
