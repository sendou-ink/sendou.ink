import type { RouteProps } from "@solidjs/router";
import { createContext, createMemo, createSignal, For } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { Input } from "~/components/Input";
import { ArrowLeft, Search } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { useDebounce } from "~/hooks/useDebounce";
import { useMetaTags } from "~/hooks/useMetaTags";
import { languages } from "~/modules/i18n/config";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { TRANSLATE_PAGE } from "~/utils/urls";
import * as queries from "../api/translate-queries";
import { DraftActions } from "../components/DraftActions";
import { TranslationProgressBar } from "../components/TranslationProgressBar";
import type * as TranslationDrafts from "../core/TranslationDrafts";
import {
	TRANSLATION_STATUSES,
	type TranslatableLanguage,
	type TranslationStatus,
} from "../translate-constants";
import { translateLanguageSearchParams } from "../translate-search-params";
import styles from "./translate.$language.module.css";

type TranslatableLanguageData = Awaited<
	ReturnType<typeof queries.languageTranslationProgress>
>;

export type TranslateLanguageOutletContext = {
	language: TranslatableLanguage;
	catalog: TranslationDrafts.Catalog;
};

/** What the layout shares with its child routes. */
export const TranslateLanguageContext =
	createContext<TranslateLanguageOutletContext>();

const ALL_NAMESPACES_KEY = "__all__";
const SEARCH_DEBOUNCE_MS = 400;
const STATUS_LABELS: Record<TranslationStatus, string> = {
	untranslated: "Untranslated",
	translated: "Translated",
	drafts: "Your drafts",
	all: "All",
};

export default function TranslateLanguageLayout(
	props: RouteProps<"/translate/:language">,
) {
	const translatable = createMemo(() =>
		queries.languageTranslationProgress(props.params.language),
	);
	const catalog = createMemo(() =>
		queries.translationCatalog(props.params.language),
	);

	const languageName = () =>
		languages.find((lang) => lang.code === translatable().language)?.name;

	useMetaTags(() => ({ title: `Translate (${languageName()})` }));

	return (
		<Main class="stack lg">
			<div class="stack md">
				<LinkButton
					to={TRANSLATE_PAGE}
					variant="minimal"
					size="small"
					icon={<ArrowLeft />}
					class="self-start"
				>
					All languages
				</LinkButton>
				<div class={styles.header}>
					<h1 class="text-xl">{languageName()}</h1>
					<DraftActions
						language={translatable().language}
						catalog={catalog()}
					/>
				</div>
				<TranslationProgressBar {...translatable().progress} />
			</div>
			<Filters
				progress={translatable().progress}
				namespaces={translatable().namespaces}
			/>
			<TranslateLanguageContext
				value={{
					get language() {
						return translatable().language;
					},
					get catalog() {
						return catalog();
					},
				}}
			>
				{/* a page the server left out, the language unknown, can't hydrate */}
				{translatable() ? props.children : null}
			</TranslateLanguageContext>
		</Main>
	);
}

function Filters(
	props: Pick<TranslatableLanguageData, "progress" | "namespaces">,
) {
	const [params, setParams] = useSearchParamsTyped(
		translateLanguageSearchParams,
	);
	// like React's state initializer: the URL's value until the user types
	const [typedSearch, setSearchInputValue] = createSignal<string | null>(null);
	const searchInputValue = () => typedSearch() ?? params().search;

	useDebounce(
		() => {
			if (searchInputValue() !== params().search) {
				setParams({ search: searchInputValue() });
			}
		},
		SEARCH_DEBOUNCE_MS,
		() => searchInputValue(),
	);

	const namespaceItems = () => [
		{
			key: ALL_NAMESPACES_KEY,
			label: "All sections",
			untranslated: props.progress.total - props.progress.translated,
		},
		...props.namespaces.map((summary) => ({
			key: summary.namespace,
			label: summary.namespace,
			untranslated: summary.total - summary.translated,
		})),
	];

	return (
		<div class={styles.filters}>
			<div class={styles.filterRow}>
				<SendouSelect
					label="Section"
					items={namespaceItems()}
					selectedKey={params().namespace ?? ALL_NAMESPACES_KEY}
					onSelectionChange={(key) =>
						setParams({
							namespace:
								key === ALL_NAMESPACES_KEY || key === null ? null : String(key),
						})
					}
					search={{}}
					data-testid="translate-namespace-select"
				>
					{(item) => (
						<SendouSelectItem id={item.key}>
							{item.label}
							{item.untranslated > 0 ? (
								<span class="text-xs text-lighter ml-1">
									({item.untranslated})
								</span>
							) : null}
						</SendouSelectItem>
					)}
				</SendouSelect>
				<div>
					<Label for="translate-search">Search</Label>
					<Input
						id="translate-search"
						type="search"
						icon={<Search />}
						value={searchInputValue()}
						placeholder="Key, English text or translation"
						onChange={(e) => setSearchInputValue(e.currentTarget.value)}
						testId="translate-search-input"
					/>
				</div>
			</div>
			<SendouChipRadioGroup wrap>
				<For each={TRANSLATION_STATUSES}>
					{(option) => (
						<SendouChipRadio
							name="translate-status"
							value={option}
							checked={params().status === option}
							onChange={(value) =>
								setParams({ status: value as TranslationStatus })
							}
						>
							{STATUS_LABELS[option]}
						</SendouChipRadio>
					)}
				</For>
			</SendouChipRadioGroup>
		</div>
	);
}
