import type { JSX } from "@solidjs/web";
import { children, createSignal } from "solid-js";
import {
	SendouTab,
	SendouTabList,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Flipper } from "~/components/Flipper";
import { useSwipeablePanes } from "~/hooks/useSwipeablePanes";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./LookingColumns.module.css";

/**
 * Looking page layout: own group (with the groups it invited below), available groups and received invitations as three columns,
 * collapsing on narrow screens into a strip of full-width panes swiped between with scroll snap, where the invited and available
 * groups share one list. The tabs follow the scroll position and scroll to a pane when clicked. The switch is a container query
 * so the page renders on the server without knowing the screen size.
 */
export function LookingColumns(props: {
	/** Changes whenever the cards might have moved, see `Flipper`. */
	flipKey: unknown;
	/** Picks the challenge wording over the invitation one. */
	isFullGroup?: boolean;
	own: { memberCount: number; content: JSX.Element } | null;
	/** Groups the own group has invited, `null` when there is no own group to invite with. */
	invited: JSX.Element | null;
	available: JSX.Element;
	availableCount: number;
	/** Shown above the available groups, first in the merged list on narrow screens. */
	pinned?: JSX.Element;
	/** `null` (or a `<Show>` showing nothing) hides the column, e.g. for a logged out visitor who can't be invited. */
	received: JSX.Element | null;
	receivedCount: number;
}) {
	const { t } = useTranslation(["q"]);
	const [selectedPane, setSelectedPane] = createSignal("groups");
	const swipeablePanes = useSwipeablePanes({
		selectedKey: selectedPane,
		onSelectionChange: setSelectedPane,
	});

	const ownContent = children(() => props.own?.content);
	const invited = children(() => props.invited);
	const available = children(() => props.available);
	const pinned = children(() => props.pinned);
	const received = children(() => props.received);

	const hasOwn = () => props.own !== null;
	const hasInvited = () => invited() !== null && invited() !== undefined;
	const hasReceived = () => received() !== null && received() !== undefined;

	const receivedHeader = () =>
		t(
			props.isFullGroup
				? "q:looking.columns.challenges"
				: "q:looking.columns.invitations",
		);

	return (
		<div ref={swipeablePanes.layoutRef} class={styles.layout}>
			<SendouTabs
				selectedKey={selectedPane()}
				onSelectionChange={swipeablePanes.scrollToPane}
				class={styles.tabs}
			>
				<SendouTabList>
					<SendouTab id="groups" number={props.availableCount}>
						{t("q:looking.columns.groups")}
					</SendouTab>
					{hasReceived() ? (
						<SendouTab id="received" number={props.receivedCount}>
							{receivedHeader()}
						</SendouTab>
					) : null}
					{hasOwn() ? (
						<SendouTab id="own" number={props.own?.memberCount}>
							{t("q:looking.columns.myGroup")}
						</SendouTab>
					) : null}
				</SendouTabList>
			</SendouTabs>
			<div {...swipeablePanes.stripProps} class={styles.strip}>
				<Flipper flipKey={props.flipKey} class={styles.columns}>
					{hasOwn() ? (
						<div class={styles.own} data-pane="own">
							<ColumnHeader>{t("q:looking.columns.myGroup")}</ColumnHeader>
							{ownContent()}
						</div>
					) : null}
					<div class={styles.groups} data-pane="groups">
						{hasInvited() ? (
							<div class={styles.invited}>
								<ColumnHeader>
									{t(
										props.isFullGroup
											? "q:looking.columns.challenged"
											: "q:looking.columns.invited",
									)}
								</ColumnHeader>
								{invited()}
							</div>
						) : null}
						<div class={styles.available}>
							<ColumnHeader>{t("q:looking.columns.available")}</ColumnHeader>
							{pinned() ? <div class={styles.pinned}>{pinned()}</div> : null}
							{available()}
						</div>
					</div>
					{hasReceived() ? (
						<div class={styles.received} data-pane="received">
							<ColumnHeader>{receivedHeader()}</ColumnHeader>
							{received()}
						</div>
					) : null}
				</Flipper>
			</div>
		</div>
	);
}

/** Wraps an invited or available group's card, keeping the sorted order once narrow screens merge the two into one list. */
export function SortedCard(props: {
	sortIndex: number;
	children: JSX.Element;
}) {
	return <div style={{ order: props.sortIndex }}>{props.children}</div>;
}

function ColumnHeader(props: { children: JSX.Element }) {
	return <div class={styles.header}>{props.children}</div>;
}
