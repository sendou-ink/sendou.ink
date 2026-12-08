// twin-of: ShareUrlButton.tsx@8858aa34a449
import { type ComponentProps, omit, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Share2 } from "~/components/icons/lucide";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { CopyToClipboardPopover } from "./CopyToClipboardPopover";

export function ShareUrlButton(
	props: { url: string } & ComponentProps<typeof SendouButton>,
) {
	const { t } = useTranslation(["common"]);
	const isHydrated = useHydrated();
	const buttonProps = omit(props, "url");

	// decided after hydration so the server and the first client render agree
	const canNativeShare = () =>
		isHydrated() && typeof navigator.share === "function";

	return (
		<Show
			when={canNativeShare()}
			fallback={
				<CopyToClipboardPopover
					url={props.url}
					trigger={
						<SendouButton
							variant="outlined"
							size="small"
							shape="circle"
							icon={<Share2 />}
							aria-label={t("common:actions.share")}
							{...buttonProps}
						/>
					}
				/>
			}
		>
			<SendouButton
				variant="outlined"
				size="small"
				shape="circle"
				icon={<Share2 />}
				onClick={() => navigator.share({ url: props.url })}
				aria-label={t("common:actions.share")}
				{...buttonProps}
			/>
		</Show>
	);
}
