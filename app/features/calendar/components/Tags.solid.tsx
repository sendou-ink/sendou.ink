// twin-of: Tags.tsx@af8e278ad7c3
import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { X } from "~/components/icons/lucide";
import type { CalendarEventTag } from "~/features/calendar/calendar-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tags as allTags } from "../calendar-constants";
import styles from "./Tags.module.css";

export function Tags(props: {
	tags: Array<CalendarEventTag>;
	small?: boolean;
	centered?: boolean;
	/** Rest are collapsed into a "+N" indicator; undefined shows all. */
	maxVisible?: number;

	/** Undefined hides the delete buttons. */
	onDelete?: (tag: CalendarEventTag) => void;
}) {
	const { t } = useTranslation();

	const visibleTags = () =>
		props.maxVisible ? props.tags.slice(0, props.maxVisible) : props.tags;
	const hiddenCount = () => props.tags.length - visibleTags().length;

	return (
		<Show when={props.tags.length > 0}>
			<ul
				class={[
					styles.tags,
					{
						[styles.small]: props.small,
						[styles.centered]: props.centered,
					},
				]}
			>
				<For each={visibleTags()}>
					{(tag) => (
						<li
							style={{ "background-color": allTags[tag].color }}
							class={styles.tag}
						>
							{t(`tag.name.${tag}`)}
							{props.onDelete ? (
								<SendouButton
									onClick={() => props.onDelete?.(tag)}
									class={styles.tagDeleteButton}
									icon={<X />}
									variant="minimal"
									aria-label="Remove date"
									size="small"
								/>
							) : null}
						</li>
					)}
				</For>
				{hiddenCount() > 0 ? (
					<li class={styles.overflowTag}>+{hiddenCount()}</li>
				) : null}
			</ul>
		</Show>
	);
}
