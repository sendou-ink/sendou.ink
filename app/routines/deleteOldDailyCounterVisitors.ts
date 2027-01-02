import * as DailyCounterRepository from "../features/analytics/DailyCounterRepository.server";
import { Routine } from "./routine.server";

export const DeleteOldDailyCounterVisitorsRoutine = new Routine({
	name: "DeleteOldDailyCounterVisitors",
	func: async () => {
		// yesterday's are kept, its last minutes are flushed after midnight
		await DailyCounterRepository.deleteVisitorsBefore(
			Temporal.Now.plainDateISO("UTC").subtract({ days: 1 }).toString(),
		);
	},
});
