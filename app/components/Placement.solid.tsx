// twin-of: Placement.tsx@5d539bc32be6
import { Match, Switch } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { ordinalSuffix } from "~/utils/i18n";
import {
	FIRST_PLACEMENT_ICON_PATH,
	SECOND_PLACEMENT_ICON_PATH,
	THIRD_PLACEMENT_ICON_PATH,
} from "~/utils/urls";

export type PlacementProps = {
	placement: number;
	iconClassName?: string;
	size?: number;
	textOnly?: boolean;
	/** Render plain text, no icon or wrapping html elements */
	plain?: boolean;
	showAsSuperscript?: boolean;
};

const getSpecialPlacementIconPath = (placement: number): string | null => {
	switch (placement) {
		case 3:
			return THIRD_PLACEMENT_ICON_PATH;
		case 2:
			return SECOND_PLACEMENT_ICON_PATH;
		case 1:
			return FIRST_PLACEMENT_ICON_PATH;
		default:
			return null;
	}
};

export function Placement(props: PlacementProps) {
	const { i18n } = useTranslation();

	const suffix = () => ordinalSuffix(props.placement, i18n.language);
	const isSuperscript = () =>
		(props.showAsSuperscript ?? true) && suffix().startsWith("^");
	const ordinalSuffixText = () => suffix().replace(/^\^/, "");

	const iconPath = () =>
		props.textOnly ? null : getSpecialPlacementIconPath(props.placement);

	const placementString = () => `${props.placement}${ordinalSuffixText()}`;

	return (
		<Switch>
			<Match when={props.plain}>{placementString()}</Match>
			<Match when={iconPath()}>
				{(path) => (
					<img
						alt={placementString()}
						title={placementString()}
						src={path()}
						class={props.iconClassName}
						height={props.size ?? 20}
						width={props.size ?? 20}
					/>
				)}
			</Match>
			<Match when={true}>
				<span>
					{props.placement}
					{isSuperscript() ? (
						<sup>{ordinalSuffixText()}</sup>
					) : (
						ordinalSuffixText()
					)}
				</span>
			</Match>
		</Switch>
	);
}
