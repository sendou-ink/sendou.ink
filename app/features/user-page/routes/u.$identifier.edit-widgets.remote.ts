"use server";

import { runAction, runLoader } from "~/glue/remote.server";
import type { RemoteActionInput, RemoteLoaderInput } from "~/glue/types";
import { action } from "../actions/u.$identifier.edit-widgets.server";
import { loader } from "../loaders/u.$identifier.edit-widgets.server";
import { userPageMiddleware } from "../user-page-middleware.server";

const middleware = [userPageMiddleware];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}

export async function act(input: RemoteActionInput) {
	return runAction(action, input, middleware);
}
