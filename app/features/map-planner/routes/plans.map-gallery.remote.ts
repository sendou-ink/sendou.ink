"use server";

import { runLoader } from "~/glue/remote.server";
import type { RemoteLoaderInput } from "~/glue/types";
import { loader } from "../loaders/plans.map-gallery.server";

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input);
}
