import * as v from "valibot";
import { _action, revalidateRoot } from "~/utils/schema";
import * as AvatarAccessory from "./core/AvatarAccessory";

const finiteNumber = v.pipe(v.number(), v.finite());

/** Putting an accessory on the logged in user's avatar, or taking it off. */
export const avatarAccessoryActionSchema = v.variant("_action", [
	v.object({
		_action: _action("WEAR"),
		accessory: v.picklist(AvatarAccessory.AVATAR_ACCESSORY_IDS),
		placement: v.object({
			x: finiteNumber,
			y: finiteNumber,
			width: finiteNumber,
			rotation: finiteNumber,
			flipped: v.boolean(),
		}),
		revalidateRoot,
	}),
	v.object({
		_action: _action("TAKE_OFF"),
		revalidateRoot,
	}),
]);
