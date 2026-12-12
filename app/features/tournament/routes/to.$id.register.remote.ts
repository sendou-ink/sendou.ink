"use server";

import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { timezoneMiddleware } from "../../timezone/timezone-middleware.server";
import { action } from "../actions/to.$id.register.server";
import { loader } from "../loaders/to.$id.register.server";

const middleware = [timezoneMiddleware];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input, middleware);
}
