// twin-of: VenueInfo.tsx@0f28b98dac26
import { LinkButton } from "~/components/elements/Button";
import { MapPin, SquareArrowOutUpRight } from "~/components/icons/lucide";
import type { Tables } from "~/db/tables";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { openStreetMapUrl } from "~/utils/urls";
import styles from "./VenueInfo.module.css";

/** Where a LAN is held: venue name, address and a link to it on OpenStreetMap. */
export function VenueInfo(props: {
	/** Of the full width row the venue card sits in, e.g. `justify-center` to center it. */
	class?: string;
	venue: Pick<
		Tables["CalendarEventVenue"],
		"name" | "address" | "latitude" | "longitude"
	>;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={[styles.container, props.class]}>
			<div class={styles.venue} data-testid="venue-info">
				<MapPin class={styles.icon} aria-hidden="true" />
				<div class={styles.name}>{props.venue.name}</div>
				<div class={styles.address}>{props.venue.address}</div>
				<LinkButton
					to={openStreetMapUrl(props.venue)}
					variant="outlined"
					size="small"
					class={styles.button}
					isExternal
				>
					{t("common:venue.openInMaps")}
					<SquareArrowOutUpRight
						class={styles.externalIcon}
						aria-hidden="true"
					/>
				</LinkButton>
			</div>
		</div>
	);
}
