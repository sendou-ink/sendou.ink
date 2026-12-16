import { subDays } from "date-fns";
import * as DailyCounterRepository from "../features/analytics/DailyCounterRepository.server";
import { dateToYYYYMMDD } from "../utils/dates";
import { Routine } from "./routine.server";

export const DeleteOldDailyCounterVisitorsRoutine = new Routine({
	name: "DeleteOldDailyCounterVisitors",
	func: async () => {
		// yesterday's are kept, its last minutes are flushed after midnight
		await DailyCounterRepository.deleteVisitorsBefore(
			dateToYYYYMMDD(subDays(new Date(), 1)),
		);
	},
});
