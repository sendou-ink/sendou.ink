"use server";

import { runAction } from "~/glue/remote.server";
import type { RemoteActionInput } from "~/glue/types";
import { action } from "../actions/plus.suggestions.comment.$tier.$userId.server";

export async function act(input: RemoteActionInput) {
	return runAction(action, input);
}
