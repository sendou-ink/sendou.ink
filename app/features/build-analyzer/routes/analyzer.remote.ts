"use server";

import { runLoader } from "~/glue/remote.server";
import type { RemoteLoaderInput } from "~/glue/types";
import { loader } from "../loaders/analyzer.server";

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input);
}
