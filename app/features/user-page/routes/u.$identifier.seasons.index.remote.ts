"use server";

import { runLoader } from "~/glue/remote.server";
import type { RemoteLoaderInput } from "~/glue/types";
import { loader } from "../loaders/u.$identifier.seasons.index.server";
import { userPageMiddleware } from "../user-page-middleware.server";

const middleware = [userPageMiddleware];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}
