import * as DailyCounters from "../features/analytics/core/DailyCounters.server";
import { Routine } from "./routine.server";

export const FlushDailyCountersRoutine = new Routine({
	name: "FlushDailyCounters",
	func: DailyCounters.flush,
});
