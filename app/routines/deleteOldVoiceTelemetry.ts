import * as VoiceRepository from "../features/voice/VoiceRepository.server";
import { daysAgo } from "../utils/dates";
import { Routine } from "./routine.server";

const SESSION_RETENTION_DAYS = 180;
const ERROR_RETENTION_DAYS = 90;

export const DeleteOldVoiceTelemetryRoutine = new Routine({
	name: "DeleteOldVoiceTelemetry",
	func: async () => {
		await VoiceRepository.deleteOlderThan({
			sessionsBefore: daysAgo(SESSION_RETENTION_DAYS),
			errorsBefore: daysAgo(ERROR_RETENTION_DAYS),
		});
	},
});
