import * as v from "valibot";
import { PRESENCE_CHOICES } from "./presence-constants";

export const presenceChoiceSchema = v.object({
	choice: v.picklist(PRESENCE_CHOICES),
});
