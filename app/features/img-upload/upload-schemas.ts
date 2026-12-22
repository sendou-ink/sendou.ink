import * as v from "valibot";
import { id } from "~/utils/schema";

/** Ids of the images of the validation queue staff approve at once. */
export const validateImagesSchema = v.pipe(
	v.array(id),
	v.minLength(1),
	v.maxLength(5),
);
