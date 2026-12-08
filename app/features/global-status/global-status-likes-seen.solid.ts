// twin-of: global-status-likes-seen.ts@ff38c54c5334
import { type Accessor, createEffect, createMemo } from "solid-js";
import * as v from "valibot";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import type { GlobalStatus } from "./global-status-types";

const seenSqLikesPersisted = PersistedState.define({
	key: "seen-sq-likes",
	storage: "local",
	schema: v.nullable(v.object({ groupId: v.number(), seenCount: v.number() })),
	default: null,
});

/**
 * Whether the queued status carries likes the user has not seen on this device
 * yet, highlighting the header's count badge. Likes count as seen once the
 * /q/looking page — where they are shown — has been viewed with them present.
 */
export function useHasUnseenSqLikes(
	status: Accessor<GlobalStatus | null>,
): Accessor<boolean> {
	const [seen] = usePersistedState(seenSqLikesPersisted);

	return createMemo(() => {
		const current = status();
		if (
			current?.state !== "SQ_QUEUED" ||
			!current.count ||
			typeof current.groupId !== "number"
		) {
			return false;
		}
		const seenLikes = seen();
		if (!seenLikes || seenLikes.groupId !== current.groupId) return true;

		return current.count > seenLikes.seenCount;
	});
}

/**
 * Records the group's likes as seen while the user is on the page showing
 * them, clearing the header badge highlight. The header's count is seen too as
 * it can run ahead of the likes shown, e.g. a liker left the looking pool.
 * Takes an accessor of the options.
 */
export function useMarkSqLikesSeen(
	options: Accessor<{
		groupId: number | undefined;
		receivedLikesCount: number;
		status: GlobalStatus | null;
	}>,
) {
	const seenLikes = createMemo(
		() => {
			const { groupId, receivedLikesCount, status } = options();
			const headerCount =
				status?.state === "SQ_QUEUED" && status.groupId === groupId
					? (status.count ?? 0)
					: 0;

			return {
				groupId,
				seenCount: Math.max(receivedLikesCount, headerCount),
			};
		},
		{
			equals: (a, b) => a.groupId === b.groupId && a.seenCount === b.seenCount,
		},
	);

	createEffect(seenLikes, ({ groupId, seenCount }) => {
		if (typeof groupId !== "number") return;

		PersistedState.write(seenSqLikesPersisted, { groupId, seenCount });
	});
}
