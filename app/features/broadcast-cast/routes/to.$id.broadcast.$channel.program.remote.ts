"use server";

import { runLoader } from "~/glue/remote.server";
import type { RemoteLoaderInput } from "~/glue/types";
import { fixedLanguageMiddleware } from "../../../modules/i18n/i18next.server";
import { loader } from "../loaders/to.$id.broadcast.$channel.program.server";

const middleware = [fixedLanguageMiddleware("en")];

export async function load(input: RemoteLoaderInput) {
	return runLoader(loader, input, middleware);
}
