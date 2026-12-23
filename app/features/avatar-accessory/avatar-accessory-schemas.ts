import * as v from "valibot";
import * as AvatarAccessory from "./core/AvatarAccessory";

const finiteNumber = v.pipe(v.number(), v.finite());

/** Putting an accessory on the logged in user's avatar. */
export const wearAvatarAccessorySchema = v.object({
	accessory: v.picklist(AvatarAccessory.AVATAR_ACCESSORY_IDS),
	placement: v.object({
		x: finiteNumber,
		y: finiteNumber,
		width: finiteNumber,
		rotation: finiteNumber,
		flipped: v.boolean(),
	}),
});
