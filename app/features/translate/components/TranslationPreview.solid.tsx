// twin-of: TranslationPreview.tsx@dc9e89b04984
import { createEffect, createMemo, Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Eye, Pencil, X } from "~/components/icons/lucide";
import { useFetcher } from "~/glue/fetcher";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	usePersistedMapState,
	usePersistedState,
} from "~/modules/persisted-state/hooks";
import type { SerializeFrom } from "~/utils/remix";
import { translatePage } from "~/utils/urls";
import * as TranslationDrafts from "../core/TranslationDrafts";
import type * as TranslationUnits from "../core/TranslationUnits";
import type { TranslateLanguageLoaderData } from "../loaders/translate.$language.server";
import {
	draftsPersisted,
	previewLanguagePersisted,
} from "../translate-persisted";
import styles from "./TranslationPreview.module.css";

const EMPTY_LANGUAGE: TranslationUnits.TranslationDrafts = {};

/**
 * Overrides the site's translations with the drafts kept in this browser when a preview was started on the
 * /translate page. Applied after hydration as the server never sees the drafts.
 */
export function TranslationPreview() {
	const { i18n } = useTranslation();
	const [previewLanguage, setPreviewLanguage] = usePersistedState(
		previewLanguagePersisted,
	);

	const isActive = createMemo(
		() => previewLanguage() !== null && i18n.language === previewLanguage(),
	);
	const allDrafts = usePersistedMapState(draftsPersisted);
	const drafts = createMemo(
		() => allDrafts()[previewLanguage() ?? ""] ?? EMPTY_LANGUAGE,
	);

	// the language's translate page has what the drafts are checked against
	const fetcher = useFetcher<SerializeFrom<TranslateLanguageLoaderData>>();
	const catalog = createMemo(() => fetcher.data()?.catalog);

	const languageToLoad = createMemo(() =>
		isActive() ? previewLanguage() : null,
	);
	createEffect(languageToLoad, (language) => {
		if (language) void fetcher.load(translatePage(language));
	});

	createEffect(
		() => ({
			isActive: isActive(),
			previewLanguage: previewLanguage(),
			catalog: catalog(),
			drafts: drafts(),
		}),
		(current) => {
			const language = current.previewLanguage;
			const currentCatalog = current.catalog;
			if (!current.isActive || !language || !currentCatalog) return;

			const { pending } = TranslationDrafts.sort({
				catalog: currentCatalog,
				drafts: current.drafts,
			});
			const apply = (namespaces: string[]) => {
				let applied = false;
				for (const namespace of namespaces) {
					if (!pending[namespace]) continue;
					if (!i18n.hasResourceBundle(language, namespace)) continue;

					i18n.addResourceBundle(
						language,
						namespace,
						pending[namespace],
						true,
						true,
					);
					applied = true;
				}

				// re-renders every component using translations
				if (applied) i18n.emit("languageChanged", i18n.language);
			};

			const onLoaded = (loaded: Record<string, Record<string, boolean>>) =>
				apply(Object.keys(loaded[language] ?? {}));

			apply(Object.keys(pending));
			i18n.on("loaded", onLoaded);

			return () => {
				i18n.off("loaded", onLoaded);
			};
		},
	);

	const stopPreview = () => {
		setPreviewLanguage(null);
		// drafts were written over the loaded translations
		window.location.reload();
	};

	return (
		<Show when={previewLanguage()}>
			{(language) => (
				<div class={styles.banner} data-testid="translation-preview-banner">
					<Eye class={styles.icon} />
					<span>Previewing your translation drafts</span>
					<div class={styles.actions}>
						<LinkButton
							to={translatePage(language())}
							size="miniscule"
							variant="minimal"
							shape="circle"
							icon={<Pencil />}
							aria-label="Edit translation drafts"
						/>
						<SendouButton
							size="miniscule"
							variant="minimal"
							shape="circle"
							icon={<X />}
							onClick={stopPreview}
							aria-label="Stop preview"
						/>
					</div>
				</div>
			)}
		</Show>
	);
}
