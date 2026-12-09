import { SendouDialog } from "~/components/elements/Dialog";
import { SendouForm } from "~/form/SendouForm";
import { pickMapFormSchema } from "../scrims-schemas";

export function PickMapDialog({
	trigger,
	heading,
	mapId,
}: {
	mapId: number;
	trigger: React.ReactElement<{ onClick?: () => void }>;
	heading: string;
}) {
	return (
		<SendouDialog heading={heading} trigger={trigger}>
			<SendouForm
				schema={pickMapFormSchema}
				defaultValues={{ mode: "SZ", mapId }}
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
