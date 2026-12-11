// twin-of: WeekToggle.tsx@a91b9e7f6c16
import type { JSX } from "@solidjs/web";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { useTranslation } from "~/modules/i18n/useTranslation";

const WEEK_VALUES = ["current", "next"] as const;

export type WeekToggleValue = (typeof WEEK_VALUES)[number];

/** The current/next week chip toggle shared by the schedule surfaces. */
export function WeekToggle(props: {
	name: string;
	value: WeekToggleValue;
	onChange: (value: WeekToggleValue) => void;
	/** Rendered after a chip's label, e.g. the editor's "not filled" marker. */
	renderExtra?: (week: WeekToggleValue) => JSX.Element;
}) {
	const { t } = useTranslation(["schedule"]);

	const label = (week: WeekToggleValue) =>
		week === "current"
			? t("schedule:team.currentWeek")
			: t("schedule:team.nextWeek");

	return (
		<SendouChipRadioGroup>
			{WEEK_VALUES.map((week) => (
				<SendouChipRadio
					name={props.name}
					value={week}
					checked={props.value === week}
					onChange={() => props.onChange(week)}
				>
					{props.renderExtra ? (
						<span>
							{label(week)}
							{props.renderExtra(week)}
						</span>
					) : (
						label(week)
					)}
				</SendouChipRadio>
			))}
		</SendouChipRadioGroup>
	);
}
