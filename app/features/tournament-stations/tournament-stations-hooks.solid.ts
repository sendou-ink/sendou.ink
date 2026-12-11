// twin-of: tournament-stations-hooks.ts@5f0ee66dcc6b
import type { Accessor } from "solid-js";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { EtaRange } from "./core/EtaSimulation";
import * as StartsIn from "./core/StartsIn";

/** Minute ticks on the clock's full minutes. */
const MINUTE_TICKS = { alignTo: new Date(0) };

/**
 * Estimated time until the match starts as text e.g. "~15–25 min", counted down every minute. `null` when it's due
 * now, too far out to show or before hydration (the server's clock is not the viewer's).
 */
export function useStartsInText(
	eta: Accessor<EtaRange | null | undefined>,
): Accessor<string | null> {
	const formatStartsIn = useFormatStartsIn();
	const minutes = useStartsInMinutes(eta);

	return () => {
		const value = minutes();
		if (!value || value.max === 0) return null;

		return formatStartsIn(value);
	};
}

/**
 * Minutes until the estimate ({@link StartsIn.minutesFromNow}), counted down every minute. `null` when it's too far out
 * to show or before hydration (the server's clock is not the viewer's).
 */
export function useStartsInMinutes(eta: Accessor<EtaRange | null | undefined>) {
	const now = useAutoRerender("minute", MINUTE_TICKS);
	const isHydrated = useHydrated();

	return () => {
		const range = eta();
		if (!range || !isHydrated()) return null;

		return StartsIn.minutesFromNow(range, now().getTime());
	};
}

/** Formats minutes until a match starts ({@link StartsIn.minutesFromNow}) e.g. "~15–25 min". */
export function useFormatStartsIn() {
	const { t } = useTranslation(["common"]);

	return (minutes: { min: number; max: number }) =>
		minutes.min === minutes.max
			? t("common:startsIn.exact", { minutes: minutes.max })
			: t("common:startsIn.range", minutes);
}
