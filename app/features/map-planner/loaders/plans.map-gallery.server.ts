import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import type { LoaderFunctionArgs } from "~/utils/http";

export const loader = ({ request }: LoaderFunctionArgs) => {
	requireDevTools(request);

	return null;
};
