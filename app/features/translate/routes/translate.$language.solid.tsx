// twin-of: translate.$language.tsx@311f24eb349f
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { createContext, createSignal, For } from "solid-js";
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
import { useLoaderData } from "~/glue/matches";
import { useDebounce } from "~/hooks/useDebounce";
import { languages } from "~/modules/i18n/config";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { metaTags } from "~/utils/remix";
import { TRANSLATE_PAGE } from "~/utils/urls";
import { DraftActions } from "../components/DraftActions";
import { TranslationProgressBar } from "../components/TranslationProgressBar";
import type * as TranslationDrafts from "../core/TranslationDrafts";
import type {
	loader,
	TranslateLanguageLoaderData,
} from "../loaders/translate.$language.server";
import {
	TRANSLATION_STATUSES,
	type TranslatableLanguage,
	type TranslationStatus,
} from "../translate-constants";
import { translateLanguageSearchParams } from "../translate-search-params";
import styles from "./translate.$language.module.css";

export type TranslateLanguageOutletContext = {
	language: TranslatableLanguage;
	catalog: TranslationDrafts.Catalog;
};

/** What React Router's outlet context passed to the child routes. */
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

export const meta: MetaFunction<typeof loader> = (args) => {
	const language = languages.find(
		(lang) => lang.code === args.loaderData?.language,
	)?.name;

	return metaTags({
		title: language ? `Translate (${language})` : "Translate",
		location: args.location,
	});
};

export default function TranslateLanguageLayout(props: {
	children?: JSX.Element;
}) {
	const data = useLoaderData<TranslateLanguageLoaderData>();

	const languageName = () =>
		languages.find((lang) => lang.code === data.language)?.name;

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
					<DraftActions language={data.language} catalog={data.catalog} />
				</div>
				<TranslationProgressBar {...data.progress} />
			</div>
			<Filters />
			<TranslateLanguageContext
				value={{
					get language() {
						return data.language;
					},
					get catalog() {
						return data.catalog;
					},
				}}
			>
				{props.children}
			</TranslateLanguageContext>
		</Main>
	);
}

function Filters() {
	const data = useLoaderData<TranslateLanguageLoaderData>();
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
			untranslated: data.progress.total - data.progress.translated,
		},
		...data.namespaces.map((summary) => ({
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
