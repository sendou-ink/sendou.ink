// twin-of: faq.tsx@dce8d61be8de

import { Main } from "~/components/Main";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";

import styles from "./faq.module.css";

const AMOUNT_OF_QUESTIONS = 7;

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
						<p class={styles.details}>{t(`faq:a${questionNumber}` as any)}</p>
					</details>
				);
			})}
		</Main>
	);
}
