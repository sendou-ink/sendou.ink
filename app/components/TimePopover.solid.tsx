// twin-of: TimePopover.tsx@447a85d950af
import { createSignal, merge } from "solid-js";
import { Check, Clipboard } from "~/components/icons/lucide";
import { useVenueTimeFormat } from "~/hooks/intl/useVenueTimeFormat";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SendouButton } from "./elements/Button";
import { SendouAnchoredPopover } from "./elements/Popover";
import { LocaleTime } from "./LocaleTime";
import styles from "./TimePopover.module.css";

export function TimePopover(props: {
	date: Date;
	options?: Intl.DateTimeFormatOptions;
	underline?: boolean;
	class?: string;
	footerText?: string;
	/** Shows the time in the venue's zone ("10:00 local") instead of the viewer's. */
	venueTimezone?: string | null;
}) {
	const merged = merge(
		{
			options: {
				minute: "numeric",
				hour: "numeric",
				day: "numeric",
				month: "numeric",
			} as Intl.DateTimeFormatOptions,
			underline: true,
		},
		props,
	);
	const [open, setOpen] = createSignal(false);

	let trigger: HTMLButtonElement | undefined;

	const { t } = useTranslation(["common"]);

	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const venueTime = useVenueTimeFormat(
		() => merged.options,
		() => props.venueTimezone,
	);

	return (
		<div>
			<button
				type="button"
				ref={trigger}
				class={[
					props.class,
					"clickable",
					styles.textOnlyButton,
					merged.underline ? styles.dotted : "",
				]}
				onClick={() => {
					setOpen(true);
				}}
			>
				{props.venueTimezone ? (
					<time
						datetime={props.date.toISOString()}
						class={{ invisible: !venueTime.isLoaded() }}
					>
						{venueTime.format(props.date).venue}
					</time>
				) : (
					<LocaleTime date={props.date} options={merged.options} inline />
				)}
			</button>
			<SendouAnchoredPopover
				isOpen={open()}
				onOpenChange={setOpen}
				triggerRef={() => trigger}
			>
				<div class="stack sm">
					<div class="text-center">
						<LocaleTime
							date={props.date}
							options={{
								timeZoneName: "long",
								hour: "numeric",
								minute: "numeric",
								timeZone: props.venueTimezone ?? undefined,
							}}
						/>
					</div>
					<SendouButton
						size="miniscule"
						variant="minimal"
						onClick={() =>
							copyToClipboard(`<t:${props.date.valueOf() / 1000}:F>`)
						}
						icon={copySuccess() ? <Check /> : <Clipboard />}
					>
						{t("common:actions.copyTimestampForDiscord")}
					</SendouButton>
					{props.footerText ? (
						<div class="text-lighter text-center mt-2 text-xs">
							{props.footerText}
						</div>
					) : null}
				</div>
			</SendouAnchoredPopover>
		</div>
	);
}
