// twin-of: dev.errors.$kind.tsx@7f27ebef70c0
import type { JSX } from "@solidjs/web";
import { Catcher } from "~/components/Catcher";
import { useLoaderData } from "~/glue/matches";
import type { loader } from "../loaders/dev.errors.$kind.server";

export default function DevErrorPage(): JSX.Element {
	const data = useLoaderData<typeof loader>();

	return <>{throwRenderError(data.kind)}</>;
}

export const ErrorBoundary = Catcher;

function throwRenderError(kind: string): never {
	throw new Error(
		`Thrown on purpose by the dev tools while rendering (${kind})`,
	);
}
