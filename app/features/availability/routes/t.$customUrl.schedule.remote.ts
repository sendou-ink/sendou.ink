"use server";

import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { timezoneMiddleware } from "../../timezone/timezone-middleware.server";
import { action } from "../actions/t.$customUrl.schedule.server";
import { loader } from "../loaders/t.$customUrl.schedule.server";

const middleware = [timezoneMiddleware];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input, middleware);
}
