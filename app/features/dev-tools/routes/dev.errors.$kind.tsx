import { useLoaderData } from "react-router";
import { Catcher } from "~/components/Catcher";
import { loader } from "../loaders/dev.errors.$kind.server";

export { loader };

export default function DevErrorPage() {
	const { kind } = useLoaderData<typeof loader>();

	throw new Error(
		`Thrown on purpose by the dev tools while rendering (${kind})`,
	);
}

export const ErrorBoundary = Catcher;
