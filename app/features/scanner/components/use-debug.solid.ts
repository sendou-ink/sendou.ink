// twin-of: use-debug.ts@dd5625dca044
import type { Accessor } from "solid-js";
import { useHasRole } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import { scannerSearchParams } from "../scanner-search-params";

/** The debug tools (frame saving, telemetry) show for devs, admins, or anyone with `?debug=true`. */
export function useDebug(): Accessor<boolean> {
	const isDev = useHasRole("DEV");
	const isAdmin = useHasRole("ADMIN");
	const [debug] = useSearchParam(scannerSearchParams, "debug");
	return () => isDev() || isAdmin() || debug();
}
