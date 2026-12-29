import { Main } from "~/components/Main";
import { useMetaTags } from "~/hooks/useMetaTags";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import { DOCS_SITE_URL, HELPDESK_PAGE } from "~/utils/urls";

import styles from "./faq.module.css";

const AMOUNT_OF_QUESTIONS = 9;
const CLOUDFLARE_WARP_URL = "https://one.one.one.one/";
const CONTRIBUTING_URL = `${DOCS_SITE_URL}/project/contributing/`;

export default function FAQPage() {
	useMetaTags(() => ({
		title: "FAQ",
		description: "Frequently asked questions",
	}));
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
									contributingLink: (text) => (
										<a href={CONTRIBUTING_URL} target="_blank" rel="noreferrer">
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
