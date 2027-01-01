import { createSignal } from "solid-js";
import { Check, Clipboard } from "~/components/icons/lucide";
import { useVenueTimeFormat } from "~/hooks/intl/useVenueTimeFormat";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { epochMilliseconds, type PointInTime } from "~/utils/dates";
import { SendouButton } from "./elements/Button";
import { SendouAnchoredPopover } from "./elements/Popover";
import { LocaleTime } from "./LocaleTime";
import styles from "./TimePopover.module.css";

const DEFAULT_OPTIONS: Intl.DateTimeFormatOptions = {
	minute: "numeric",
	hour: "numeric",
	day: "numeric",
	month: "numeric",
};

export function TimePopover(props: {
	date: PointInTime;
	options?: Intl.DateTimeFormatOptions;
	underline?: boolean;
	class?: string;
	footerText?: string;
	/** Shows the time in the venue's zone ("10:00 local") instead of the viewer's. */
	venueTimezone?: string | null;
}) {
	const [open, setOpen] = createSignal(false);

	let trigger: HTMLButtonElement | undefined;

	const { t } = useTranslation(["common"]);

	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const options = () => props.options ?? DEFAULT_OPTIONS;

	const venueTime = useVenueTimeFormat(options, () => props.venueTimezone);

	return (
		<div>
			<button
				type="button"
				ref={trigger}
				class={[
					props.class,
					"clickable",
					styles.textOnlyButton,
					(props.underline ?? true) ? styles.dotted : "",
				]}
				onClick={() => {
					setOpen(true);
				}}
			>
				{props.venueTimezone ? (
					<time
						datetime={new Date(epochMilliseconds(props.date)).toISOString()}
						class={{ invisible: !venueTime.isLoaded() }}
					>
						{venueTime.format(props.date).venue}
					</time>
				) : (
					<LocaleTime date={props.date} options={options()} inline />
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
							copyToClipboard(
								`<t:${Math.floor(epochMilliseconds(props.date) / 1000)}:F>`,
							)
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
