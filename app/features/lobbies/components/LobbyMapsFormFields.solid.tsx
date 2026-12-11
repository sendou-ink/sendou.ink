// twin-of: LobbyMapsFormFields.tsx@7c1e35d8724f
import { Match, Switch } from "solid-js";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { FormField } from "~/form/FormField";
import { useFormFieldContext } from "~/form/SendouForm";

/** The maps select, with the tournament search or the map pool picker when the maps come from one. */
export function LobbyMapsFormFields() {
	return (
		<>
			<FormField name="maps" />
			<MapsSourceFormField />
		</>
	);
}

function MapsSourceFormField() {
	const { values } = useFormFieldContext();
	const quickFill = useMapPoolQuickFill();

	return (
		<Switch>
			<Match when={values().maps === "TOURNAMENT"}>
				<FormField name="mapsTournamentId" />
			</Match>
			<Match when={values().maps === "CUSTOM"}>
				<FormField name="mapPool" options={{ quickFill: quickFill() }} />
			</Match>
		</Switch>
	);
}
