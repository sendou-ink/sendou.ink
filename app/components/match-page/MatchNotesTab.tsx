import { MapNoteList } from "~/features/map-notes/components/MapNoteList";
import type { StageId } from "~/modules/in-game-lists/types";
import { SendouTabPanel } from "../elements/Tabs";
import { TAB_KEYS } from "./MatchTabs";

/** The viewer's own map notes of the stage being played, in any mode. */
export function MatchNotesTab({ stageId }: { stageId: StageId }) {
	return (
		<SendouTabPanel id={TAB_KEYS.NOTES}>
			<MapNoteList key={stageId} stageId={stageId} />
		</SendouTabPanel>
	);
}
