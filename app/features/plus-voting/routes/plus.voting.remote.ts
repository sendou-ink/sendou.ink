"use server";

import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { action } from "../actions/plus.voting.server";
import { loader } from "../loaders/plus.voting.server";

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input);
}
