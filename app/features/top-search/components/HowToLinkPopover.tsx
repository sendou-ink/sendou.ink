import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./HowToLinkPopover.module.css";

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
				<div>
					<Trans
						t={t as (key: string) => string}
						i18nKey="common:xsearch.link.helpdesk"
						components={{
							helpdeskLink: (text) => (
								<a href={helpdeskNewPage({ category: "LINK_X_RANK" })}>
									{text}
								</a>
							),
						}}
					/>
				</div>
			</div>
		</SendouPopover>
	);
}
