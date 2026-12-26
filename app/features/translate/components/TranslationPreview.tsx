import { createEffect, createMemo, Loading, Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Eye, Pencil, X } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	usePersistedMapState,
	usePersistedState,
} from "~/modules/persisted-state/hooks";
import { translatePage } from "~/utils/urls";
import * as queries from "../api/translate-queries";
import * as TranslationDrafts from "../core/TranslationDrafts";
import type * as TranslationUnits from "../core/TranslationUnits";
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

	const languageToShow = () =>
		i18n.language === previewLanguage() ? previewLanguage() : null;

	const stopPreview = () => {
		setPreviewLanguage(null);
		// drafts were written over the loaded translations
		window.location.reload();
	};

	return (
		<>
			<Show when={languageToShow()}>
				{(language) => (
					<Loading>
						<DraftsInPage language={language()} />
					</Loading>
				)}
			</Show>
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
		</>
	);
}

/** Renders nothing: keeps the page's texts showing the language's drafts while mounted. */
function DraftsInPage(props: { language: string }) {
	const allDrafts = usePersistedMapState(draftsPersisted);
	const drafts = () => allDrafts()[props.language] ?? EMPTY_LANGUAGE;
	// what the drafts are checked against; without it the site just shows without them
	const catalog = createMemo(() =>
		queries.translationCatalog(props.language).catch(() => null),
	);

	// outlives a change of the drafts, so a changed draft replaces the text it was written for
	const rewrites: Rewrites = new WeakMap();

	createEffect(
		() => ({ catalog: catalog(), drafts: drafts() }),
		(current) => {
			if (!current.catalog) return;

			const { pending } = TranslationDrafts.sort({
				catalog: current.catalog,
				drafts: current.drafts,
			});
			return showDrafts(draftReplacements(current.catalog, pending), rewrites);
		},
	);

	return null;
}

interface DraftReplacement {
	/** Matches a text showing the current translation, capturing the values of its variables. */
	pattern: RegExp;
	variables: string[];
	draft: string;
}

/** The texts and attributes showing a draft, with what the site had in them. */
type Rewrites = WeakMap<
	Node,
	Record<string, { original: string; shown: string }>
>;

/** Texts about the translations, e.g. the current translation on the /translate page. */
const NOT_PREVIEWED_SELECTOR = '[translate="no"]';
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
function showDrafts(replacements: DraftReplacement[], rewrites: Rewrites) {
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

	const rewrite = (
		node: Node,
		name: string,
		current: string,
		write: (text: string) => void,
	) => {
		const previous = rewrites.get(node)?.[name];
		const original = previous?.shown === current ? previous.original : current;
		const shown = replace(original);
		if (shown === current) return;

		rewrites.set(node, { ...rewrites.get(node), [name]: { original, shown } });
		write(shown);
	};

	const apply = (root: Node) => {
		const element = root instanceof Element ? root : root.parentElement;
		if (element?.closest(NOT_PREVIEWED_SELECTOR)) return;

		const walker = document.createTreeWalker(
			root,
			NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
			(node) =>
				node instanceof Element && node.matches(NOT_PREVIEWED_SELECTOR)
					? NodeFilter.FILTER_REJECT
					: NodeFilter.FILTER_ACCEPT,
		);
		for (let node: Node | null = root; node; node = walker.nextNode()) {
			if (node instanceof Text) {
				const text = node;
				rewrite(text, "#text", text.data, (shown) => {
					text.data = shown;
				});
				continue;
			}
			if (!(node instanceof Element)) continue;
			const labelled = node;
			for (const attribute of PREVIEWED_ATTRIBUTES) {
				const value = labelled.getAttribute(attribute);
				if (value === null) continue;
				rewrite(labelled, attribute, value, (shown) =>
					labelled.setAttribute(attribute, shown),
				);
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
