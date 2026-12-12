"use server";

import { action } from "~/features/availability/actions/events.server";
import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { timezoneMiddleware } from "../../timezone/timezone-middleware.server";
import { loader } from "../loaders/events.server";

const middleware = [timezoneMiddleware];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input, middleware);
}
