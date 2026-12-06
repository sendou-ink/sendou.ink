import type { LoaderFunctionArgs } from "react-router";
import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";

export const loader = ({ request }: LoaderFunctionArgs) => {
	requireDevTools(request);

	return null;
};
