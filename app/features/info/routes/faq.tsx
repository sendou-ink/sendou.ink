import { Trans, useTranslation } from "react-i18next";
import { Link, type MetaFunction } from "react-router";
import { Main } from "~/components/Main";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HELPDESK_PAGE } from "~/utils/urls";

import styles from "./faq.module.css";

const AMOUNT_OF_QUESTIONS = 8;
const CLOUDFLARE_WARP_URL = "https://one.one.one.one/";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "FAQ",
		description: "Frequently asked questions",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "faq",
};

export default function FAQPage() {
	const { t } = useTranslation(["faq", "common"]);

	return (
		<Main className="stack md">
			{new Array(AMOUNT_OF_QUESTIONS).fill(null).map((_, i) => {
				const questionNumber = i + 1;
				return (
					<details key={i}>
						<summary className={styles.summary}>
							{t(`faq:q${questionNumber}` as any)}
						</summary>
						<p className={styles.details}>
							<Trans
								t={t}
								i18nKey={`faq:a${questionNumber}` as any}
								components={{
									helpdeskLink: <Link to={HELPDESK_PAGE} />,
									warpLink: (
										<a
											href={CLOUDFLARE_WARP_URL}
											target="_blank"
											rel="noreferrer"
										>
											1.1.1.1
										</a>
									),
								}}
							/>
						</p>
					</details>
				);
			})}
		</Main>
	);
}
