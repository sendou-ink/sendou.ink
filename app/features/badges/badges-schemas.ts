import * as v from "valibot";
import { id, noDuplicates } from "~/utils/schema";
import { BADGE } from "./badges-constants";

export const editBadgeManagersSchema = v.object({
	badgeId: id,
	managerIds: v.pipe(
		v.array(id),
		v.check((managerIds) => noDuplicates(managerIds)),
	),
});

export const editBadgeOwnersSchema = v.object({
	badgeId: id,
	/** An owner's id is listed once for every copy they own. */
	ownerIds: v.pipe(v.array(id), v.maxLength(BADGE.OWNERS_MAX_LENGTH)),
});
