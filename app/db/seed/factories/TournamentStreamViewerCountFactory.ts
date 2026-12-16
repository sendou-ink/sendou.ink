import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = Parameters<
	typeof LiveStreamRepository.insertTournamentStreamViewerCounts
>[0][number];

export const { create } = defineFactory({
	defaults: ({ seq }) => ({
		platform: "TWITCH" as const,
		account: `streamer_${seq}`,
		userId: null,
		viewerCount: 10,
		timestamp: databaseTimestampNow(),
	}),
	insert: async (args: InsertArgs) => {
		const [row] = await LiveStreamRepository.insertTournamentStreamViewerCounts(
			[args],
		);
		invariant(row, "Viewer count sample was not inserted");

		return row;
	},
});
