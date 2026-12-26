import { Match, Switch } from "solid-js";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { FormField } from "~/form/FormField";
import { useFormValue } from "~/form/SendouForm";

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
	const maps = useFormValue("maps");
	const quickFill = useMapPoolQuickFill();

	return (
		<Switch>
			<Match when={maps() === "TOURNAMENT"}>
				<FormField name="mapsTournamentId" />
			</Match>
			<Match when={maps() === "CUSTOM"}>
				<FormField name="mapPool" options={{ quickFill: quickFill() }} />
			</Match>
		</Switch>
	);
}
