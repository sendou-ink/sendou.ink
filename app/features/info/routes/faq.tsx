import { Main } from "~/components/Main";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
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
		<Main class="stack md">
			{new Array(AMOUNT_OF_QUESTIONS).fill(null).map((_, i) => {
				const questionNumber = i + 1;
				return (
					<details>
						<summary class={styles.summary}>
							{t(`faq:q${questionNumber}` as any)}
						</summary>
						<p class={styles.details}>
							<Trans
								t={t as (key: string) => string}
								i18nKey={`faq:a${questionNumber}`}
								components={{
									helpdeskLink: (text) => <a href={HELPDESK_PAGE}>{text}</a>,
									warpLink: (text) => (
										<a
											href={CLOUDFLARE_WARP_URL}
											target="_blank"
											rel="noreferrer"
										>
											{text}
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
