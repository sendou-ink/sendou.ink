import { Show } from "solid-js";
import { MapNoteList } from "~/features/map-notes/components/MapNoteList";
import type { StageId } from "~/modules/in-game-lists/types";
import { SendouTabPanel } from "../elements/Tabs";
import { TAB_KEYS } from "./MatchTabs";

/** The viewer's own map notes of the stage being played, in any mode. `onDeleted` runs once a note has been deleted. */
export function MatchNotesTab(props: {
	stageId: StageId;
	onDeleted?: () => void;
}) {
	return (
		<SendouTabPanel id={TAB_KEYS.NOTES}>
			{/* keyed so a stage change remounts the list */}
			<Show when={String(props.stageId)} keyed>
				{(_stageKey) => (
					<MapNoteList stageId={props.stageId} onDeleted={props.onDeleted} />
				)}
			</Show>
		</SendouTabPanel>
	);
}
