// twin-of: SecondaryAction.tsx@4b17d5adbc56
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { ChevronUp } from "~/components/icons/lucide";
import { SendouButton } from "../elements/Button";
import styles from "./SecondaryAction.module.css";

interface SecondaryActionProps {
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
	collapsedLabel: string;
	collapsedIcon?: JSX.Element;
	expandedAriaLabel?: string;
	/** Only content in the tab: always open, no collapse toggle, no striped footer styling. */
	standalone?: boolean;
	/** Always open without the collapse toggle, keeping the footer styling. */
	alwaysOpen?: boolean;
	children: JSX.Element;
}

/** Panel for follow-up match actions (weapon reporting etc.), a striped footer beneath the primary action card. */
export function SecondaryAction(props: SecondaryActionProps) {
	const footerClass = () => (props.standalone ? undefined : styles.footer);
	const collapsible = () => !props.standalone && !props.alwaysOpen;

	return (
		<Show
			when={props.isOpen || !collapsible()}
			fallback={
				<div class={[styles.collapsed, footerClass()]}>
					<SendouButton
						variant="minimal"
						size="small"
						icon={props.collapsedIcon}
						onClick={() => props.onOpenChange(true)}
						testId="expand-secondary-action-button"
					>
						{props.collapsedLabel}
					</SendouButton>
				</div>
			}
		>
			<div class={[styles.expanded, footerClass()]}>
				{collapsible() ? (
					<SendouButton
						variant="minimal"
						size="miniscule"
						icon={<ChevronUp size={22} />}
						onClick={() => props.onOpenChange(false)}
						class={styles.collapseButton}
						aria-label={props.expandedAriaLabel ?? props.collapsedLabel}
						testId="collapse-secondary-action-button"
					/>
				) : null}
				{props.children}
			</div>
		</Show>
	);
}
