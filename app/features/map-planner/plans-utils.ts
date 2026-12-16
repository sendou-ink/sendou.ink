import { format } from "date-fns";
import { stagesObj } from "~/modules/in-game-lists/stage-ids";
import type { PlanDocument } from "./core/PlanDocument";

/** Name of a downloaded plan file or image without the extension, e.g. `plan-sturgeon-shipyard-SZ-2026-11-21`, `plan-blank-SZ-2026-11-21` on a blank map. */
export function planFileName(document: PlanDocument, date: Date) {
	const stageKey =
		document.stageId === null
			? "blank"
			: (Object.entries(stagesObj).find(
					([, stageId]) => stageId === document.stageId,
				)?.[0] ?? String(document.stageId));
	const stage = stageKey.toLowerCase().replaceAll("_", "-");

	return `plan-${stage}-${document.objective.mode}-${format(date, "yyyy-MM-dd")}`;
}

/** Whether the key press belongs to an IME composition, e.g. the Enter confirming Japanese text. */
export function isComposing(
	event: Pick<KeyboardEvent, "isComposing" | "keyCode">,
) {
	return event.isComposing || event.keyCode === 229;
}
