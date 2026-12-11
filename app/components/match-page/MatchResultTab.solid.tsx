// twin-of: MatchResultTab.tsx@f803c4fcb049
import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import { SendouTabPanel } from "../elements/Tabs";
import { TAB_KEYS } from "./MatchTabs";
import { MatchTimeline, type MatchTimelineProps } from "./MatchTimeline";

export function MatchResultTab(
	props: MatchTimelineProps & { children?: JSX.Element },
) {
	const timelineProps = omit(props, "children");

	return (
		<SendouTabPanel id={TAB_KEYS.RESULT}>
			<MatchTimeline {...timelineProps} />
			{props.children}
		</SendouTabPanel>
	);
}
