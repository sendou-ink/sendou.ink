"use server";

import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { action } from "../actions/feed.$id.server";
import { loader } from "../loaders/feed.$id.server";

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input);
}
