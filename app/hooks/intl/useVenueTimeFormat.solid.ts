// twin-of: useVenueTimeFormat.ts@1adcbb4bc271
import type { Accessor } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useDateTimeFormat } from "./useDateTimeFormat";

type MaybeAccessor<T> = T | Accessor<T>;

/**
 * Formats the times of an event held at a venue: `venue` is the time in the venue's zone ("10:00 local"), `viewer`
 * the viewer's own ("17:00 your time"), `null` when it reads the same. Without a venue zone (online event) `venue`
 * is `null` and `viewer` the plain time. `formatRange` does the same for a range ("10:00 – 11:00 local").
 * SSR-safe like `useDateTimeFormat`.
 *
 * `options` and `venueTimezone` may be accessors; `format` and `formatRange` read reactive state (call them in
 * JSX or a memo) and `isLoaded` is an accessor.
 */
export function useVenueTimeFormat(
	options: MaybeAccessor<Intl.DateTimeFormatOptions>,
	venueTimezone: MaybeAccessor<string | null | undefined>,
) {
	const { t } = useTranslation(["common"]);
	const { formatter: venueFormatter, isLoaded } = useDateTimeFormat(() => ({
		...access(options),
		timeZone: access(venueTimezone) ?? undefined,
	}));
	const { formatter: viewerFormatter } = useDateTimeFormat(() =>
		access(options),
	);

	type Formatter = ReturnType<typeof viewerFormatter>;

	const present = (formatWith: (formatter: Formatter) => string) => {
		const viewerTime = formatWith(viewerFormatter());
		if (!access(venueTimezone)) return { venue: null, viewer: viewerTime };

		const venueTime = formatWith(venueFormatter());
		// keeps the SSR placeholder free of the "local" text
		if (!isLoaded()) return { venue: venueTime, viewer: null };

		return {
			venue: t("common:venueTime.local", { time: venueTime }),
			viewer:
				venueTime === viewerTime
					? null
					: t("common:venueTime.viewer", { time: viewerTime }),
		};
	};

	const format = (date: Date | number) =>
		present((formatter) => formatter.format(date));

	const formatRange = (from: Date | number, to: Date | number) =>
		present((formatter) => formatter.formatRange(from, to));

	return { format, formatRange, isLoaded };
}

function access<T>(value: MaybeAccessor<T>): T {
	return typeof value === "function" ? (value as Accessor<T>)() : value;
}
