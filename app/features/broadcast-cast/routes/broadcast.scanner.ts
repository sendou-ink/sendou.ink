import { getUser } from "~/features/auth/core/user.server";
import type { SerializeFrom } from "~/utils/types";
import { findScannerBroadcast } from "../broadcast-cast-utils.server";

export type BroadcastScannerResponse = SerializeFrom<typeof GET>;

/** The broadcast the logged in user's scanner follows, see `findScannerBroadcast`. */
export const GET = async () => {
	const user = getUser();

	return { broadcast: user ? await findScannerBroadcast(user.id) : null };
};
