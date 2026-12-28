import * as v from "valibot";
import { userSearch } from "~/form/fields";
import { id } from "~/utils/schema";

export const sendFriendRequestFormSchema = v.object({
	userId: userSearch({ label: "labels.friendUser" }),
});

export const setFriendPinnedSchema = v.object({
	friendshipId: id,
	isPinned: v.boolean(),
});
