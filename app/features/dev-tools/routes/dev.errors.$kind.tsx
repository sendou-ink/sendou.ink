import type { RouteProps } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo } from "solid-js";
import { Catcher } from "~/components/Catcher";
import * as queries from "../api/dev-error-queries";

export default function DevErrorPage(
	props: RouteProps<"/dev/errors/:kind">,
): JSX.Element {
	const data = createMemo(() => queries.devError(props.params.kind));

	return <>{throwRenderError(data().kind)}</>;
}

export const ErrorBoundary = Catcher;

function throwRenderError(kind: string): never {
	throw new Error(
		`Thrown on purpose by the dev tools while rendering (${kind})`,
	);
}
