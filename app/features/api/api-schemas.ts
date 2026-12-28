import * as v from "valibot";

export const apiTokenTypeSchema = v.picklist(["read", "write"]);
