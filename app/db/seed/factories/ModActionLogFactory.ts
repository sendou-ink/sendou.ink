import type { ModActionLogEntry } from "~/features/admin/admin-constants";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import { actAs } from "../core/actAs";
import { backdate } from "../core/backdate";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = {
	/** The staff member who took the action. */
	actorUserId: number;
	entry: ModActionLogEntry;
};

type Options = {
	/** When the action was taken, for one that should look older than now. */
	createdAt?: Date;
};

/** Logs an action `actorUserId` took for the mod log. */
export const { create } = defineFactory({
	insert: ({ actorUserId, entry }: InsertArgs) =>
		actAs(actorUserId, () => ModActionLogRepository.insert(entry)),
	applyOptions: async (row, { createdAt }: Options) => {
		await backdate("ModActionLog", row.id, { createdAt });
	},
});
