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
 * Shows the drafts kept in this browser in place of the site's translations when a preview was started on
 * the /translate page. The client's texts are compiled in (`vite-i18n-plugin.ts`), so the rendered page is
 * rewritten instead: every text and labelling attribute showing a draft's current translation (with any
 * `{{variables}}` filled in) is replaced by the draft, also as the page updates. Applied after hydration as
 * the server never sees the drafts.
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
			catalog: catalog(),
			drafts: drafts(),
		}),
		(current) => {
			const currentCatalog = current.catalog;
			if (!current.isActive || !currentCatalog) return;

			const { pending } = TranslationDrafts.sort({
				catalog: currentCatalog,
				drafts: current.drafts,
			});
			const replacements = draftReplacements(currentCatalog, pending);
			if (replacements.length === 0) return;

			return showDrafts(replacements);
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

interface DraftReplacement {
	/** Matches a text showing the current translation, capturing the values of its variables. */
	pattern: RegExp;
	variables: string[];
	draft: string;
}

const PREVIEWED_ATTRIBUTES = ["aria-label", "placeholder", "title", "alt"];

function draftReplacements(
	catalog: TranslationDrafts.Catalog,
	pending: TranslationUnits.Translations,
): DraftReplacement[] {
	const replacements: DraftReplacement[] = [];
	for (const [namespace, namespaceDrafts] of Object.entries(pending)) {
		for (const [key, draft] of Object.entries(namespaceDrafts)) {
			const current =
				catalog.translations[namespace]?.[key] ||
				catalog.english[namespace]?.[key];
			if (!current) continue;

			const variables: string[] = [];
			const source = current
				.split(/(\{\{-?.+?\}\})/)
				.map((part) => {
					const variable = part.match(/^\{\{-?(.+?)\}\}$/);
					if (!variable) return escapeRegExp(part);
					variables.push(variable[1].trim());
					return "(.*?)";
				})
				.join("");
			replacements.push({
				pattern: new RegExp(`^(\\s*)${source}(\\s*)$`),
				variables,
				draft,
			});
		}
	}

	return replacements;
}

/** Replaces the drafts' current texts in the page until the returned cleanup runs. */
function showDrafts(replacements: DraftReplacement[]) {
	const replace = (text: string) => {
		for (const { pattern, variables, draft } of replacements) {
			const match = text.match(pattern);
			if (!match) continue;

			const values = match.slice(2, -1);
			const filled = draft.replace(/\{\{-?(.+?)\}\}/g, (variable, name) => {
				const index = variables.indexOf(name.trim());
				return index === -1 ? variable : values[index];
			});
			return `${match[1]}${filled}${match[match.length - 1]}`;
		}
		return text;
	};

	const apply = (root: Node) => {
		const walker = document.createTreeWalker(
			root,
			NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
		);
		for (let node: Node | null = root; node; node = walker.nextNode()) {
			if (node instanceof Text) {
				const replaced = replace(node.data);
				if (replaced !== node.data) node.data = replaced;
				continue;
			}
			if (!(node instanceof Element)) continue;
			for (const attribute of PREVIEWED_ATTRIBUTES) {
				const value = node.getAttribute(attribute);
				if (value === null) continue;
				const replaced = replace(value);
				if (replaced !== value) node.setAttribute(attribute, replaced);
			}
		}
	};

	apply(document.body);
	const observer = new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type === "childList") {
				for (const node of mutation.addedNodes) apply(node);
			} else {
				apply(mutation.target);
			}
		}
	});
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		characterData: true,
		attributes: true,
		attributeFilter: PREVIEWED_ATTRIBUTES,
	});

	return () => observer.disconnect();
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
