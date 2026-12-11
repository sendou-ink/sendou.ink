// twin-of: HowToLinkPopover.tsx@5cc94dcfa8d2
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOU_INK_DISCORD_URL } from "~/utils/urls";
import styles from "./HowToLinkPopover.module.css";

const EXAMPLE_PLAYER_URL = "https://sendou.ink/xsearch/player/0";

export function HowToLinkPopover() {
	const { t } = useTranslation(["common"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton variant="minimal" size="small" class="self-start">
					{t("common:xsearch.link.trigger")}
				</SendouButton>
			}
		>
			<div class={styles.content}>
				<div>
					<div class="font-bold">{t("common:xsearch.link.about.title")}</div>
					<ul class={styles.list}>
						<li>{t("common:xsearch.link.about.endPower")}</li>
						<li>{t("common:xsearch.link.about.notPeak")}</li>
						<li>{t("common:xsearch.link.about.wait")}</li>
					</ul>
				</div>
				<div class="stack sm">
					<div>
						<Trans
							t={t as (key: string) => string}
							i18nKey="common:xsearch.link.example"
							components={[
								(text) => text,
								(text) => (
									<a
										href={SENDOU_INK_DISCORD_URL}
										target="_blank"
										rel="noreferrer"
									>
										{text}
									</a>
								),
							]}
						/>
					</div>
					<code class={styles.example}>
						{t("common:xsearch.link.exampleRequest")} {EXAMPLE_PLAYER_URL}
					</code>
				</div>
				<div class="text-lighter">{t("common:xsearch.link.noScreenshots")}</div>
			</div>
		</SendouPopover>
	);
}
