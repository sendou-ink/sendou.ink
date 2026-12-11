// twin-of: InfoPopover.tsx@4b5a45b43a5d
import type { JSX } from "@solidjs/web";
import { SendouPopover } from "./elements/Popover";
import { WithTriggerProps } from "./elements/Trigger";
import styles from "./InfoPopover.module.css";

export function InfoPopover(props: {
	children: JSX.Element;
	tiny?: boolean;
	class?: string;
}) {
	return (
		<SendouPopover
			trigger={
				<WithTriggerProps>
					{(trigger) => (
						<button
							type="button"
							class={[
								styles.trigger,
								props.class,
								{ [styles.triggerTiny]: props.tiny },
							]}
							{...trigger}
						>
							?
						</button>
					)}
				</WithTriggerProps>
			}
		>
			{props.children}
		</SendouPopover>
	);
}
