// twin-of: translate.tsx@e609515a1c9d

import { For } from "solid-js";
import { Main } from "~/components/Main";
import { useLoaderData } from "~/glue/matches";
import { languages } from "~/modules/i18n/config";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import { translatePage } from "~/utils/urls";
import { TranslationProgressBar } from "../components/TranslationProgressBar";
import type { loader } from "../loaders/translate.server";
import styles from "./translate.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Translate",
		description:
			"Help translate sendou.ink, the competitive Splatoon hub, into your language.",
		location: args.location,
	});
};

export default function TranslatePage() {
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			<div class="stack sm">
				<h1 class="text-xl">Translate sendou.ink</h1>
				<p>
					Help bring sendou.ink to your language! Anyone can translate, pick a
					language to see the texts that are waiting for a translation.
				</p>
				<p class="text-sm text-lighter">
					Your translations are saved as drafts in this browser and you can
					preview them on the site. When you are done, download the translation
					files and upload them to GitHub or send them to Sendou to make them
					live for everyone. To continue in another browser, import the
					downloaded files there.
				</p>
			</div>
			<ul class={styles.languages}>
				<For each={data.languages}>
					{(progress) => (
						<li>
							<a
								href={translatePage(progress.language)}
								class={styles.language}
								data-testid={`translate-language-${progress.language}`}
							>
								<span class={styles.languageName}>
									{
										languages.find((lang) => lang.code === progress.language)
											?.name
									}
									<span class="text-xs text-lighter">{progress.language}</span>
								</span>
								<TranslationProgressBar {...progress} />
							</a>
						</li>
					)}
				</For>
			</ul>
		</Main>
	);
}
