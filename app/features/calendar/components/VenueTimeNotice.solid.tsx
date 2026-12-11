// twin-of: VenueTimeNotice.tsx@b4af89199d51
import { FormMessage } from "~/components/FormMessage";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { localTimeZone, zonesReadSameClock } from "~/utils/dates";

/** Tells a form's times are entered in the venue's zone, shown only when it reads another clock than the browser's. */
export function VenueTimeNotice(props: { timeZone: string | null }) {
	const { t } = useTranslation(["forms"]);
	const isHydrated = useHydrated();

	return (
		<>
			{props.timeZone &&
			isHydrated() &&
			!zonesReadSameClock(props.timeZone, localTimeZone()) ? (
				<FormMessage type="info" spaced={false}>
					{t("forms:datetime.venueTimeNotice", { timeZone: props.timeZone })}
				</FormMessage>
			) : null}
		</>
	);
}
