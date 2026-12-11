// twin-of: SeasonSelect.tsx@61faf863090c
import { For } from "solid-js";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import * as Seasons from "~/features/mmr/core/Seasons";

/**
 * Select of the started seasons, grouped by start year. `label` is the localized word for
 * "season", used as the label and as each season name's prefix; `isSeasonDisabled` blocks the seasons it returns `true` for.
 */
export function SeasonSelect(props: {
	label: string;
	season: number;
	onChange: (season: number) => void;
	isSeasonDisabled?: (season: number) => boolean;
}) {
	const items = seasonsByYear();

	return (
		<SendouSelect
			label={props.label}
			selectedKey={props.season}
			onSelectionChange={(seasonNth) => props.onChange(Number(seasonNth))}
			items={items}
		>
			{(group: SeasonsOfYear) => (
				<SendouSelectItemSection heading={group.year}>
					<For each={group.seasons}>
						{(seasonNth) => (
							<SendouSelectItem
								id={seasonNth}
								isDisabled={props.isSeasonDisabled?.(seasonNth)}
							>
								{`${props.label} ${seasonNth}`}
							</SendouSelectItem>
						)}
					</For>
				</SendouSelectItemSection>
			)}
		</SendouSelect>
	);
}

type SeasonsOfYear = ReturnType<typeof seasonsByYear>[number];

function seasonsByYear() {
	const grouped = Object.groupBy(Seasons.allStarted(), (seasonNth) =>
		Seasons.nthToDateRange(seasonNth).starts.getFullYear(),
	);

	return Object.entries(grouped)
		.sort(([yearA], [yearB]) => Number(yearB) - Number(yearA))
		.map(([year, seasons]) => ({
			year,
			key: year,
			seasons: (seasons ?? []).sort((a, b) => b - a),
		}));
}
