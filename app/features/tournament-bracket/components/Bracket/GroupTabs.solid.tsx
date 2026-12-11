// twin-of: GroupTabs.tsx@17e65413fd89
import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { Bracket as BracketType } from "../../core/Bracket";
import { tournamentBracketsSearchParams } from "../../tournament-bracket-search-params";
import { groupNumberToLetters } from "../../tournament-bracket-utils";
import styles from "./GroupTabs.module.css";

/** Switches the group shown of a bracket whose groups are viewed one at a time. Nothing with only one group. */
export function GroupTabs(props: {
	bracket: BracketType;
	selectedGroupId: number;
}) {
	const [, setSelectedGroupId] = useSearchParam(
		tournamentBracketsSearchParams,
		"group",
	);

	const groups = () => bracketGroups(props.bracket);

	return (
		<Show when={groups().length > 1}>
			<div class="stack horizontal">
				<For each={groups()} keyed={(group) => group.groupId}>
					{(group) => (
						<SendouButton
							onClick={() => setSelectedGroupId(group().groupId)}
							class={`${styles.groupTab} ${styles.groupTabBig}${
								props.selectedGroupId === group().groupId
									? ` ${styles.groupTabSelected}`
									: ""
							}`}
							aria-pressed={
								props.selectedGroupId === group().groupId ? "true" : "false"
							}
							data-testid={`group-${group().letters}-button`}
						>
							{group().letters}
						</SendouButton>
					)}
				</For>
			</div>
		</Show>
	);
}

/** Groups of the bracket with their letters, e.g. "A" for the first. */
export function bracketGroups(bracket: BracketType) {
	return bracket.data.group.map((group) => ({
		letters: groupNumberToLetters(group.number),
		groupId: group.id,
	}));
}
