import * as v from "valibot";
import { id } from "~/utils/schema";

export const validateImagesSchema = v.pipe(
	v.array(id),
	v.minLength(1),
	v.maxLength(5),
);
