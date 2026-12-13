import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import styles from "./HowToLinkPopover.module.css";

export function HowToLinkPopover() {
	const { t } = useTranslation(["common"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton variant="minimal" size="small" className="self-start">
					{t("common:xsearch.link.trigger")}
				</SendouButton>
			}
		>
			<div className={styles.content}>
				<div>
					<div className="font-bold">
						{t("common:xsearch.link.about.title")}
					</div>
					<ul className={styles.list}>
						<li>{t("common:xsearch.link.about.endPower")}</li>
						<li>{t("common:xsearch.link.about.notPeak")}</li>
						<li>{t("common:xsearch.link.about.wait")}</li>
					</ul>
				</div>
				<div>
					<Trans
						t={t}
						i18nKey="common:xsearch.link.helpdesk"
						components={{
							helpdeskLink: (
								<Link to={helpdeskNewPage({ category: "LINK_X_RANK" })} />
							),
						}}
					/>
				</div>
			</div>
		</SendouPopover>
	);
}
