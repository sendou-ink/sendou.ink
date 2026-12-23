import { useLocation, useNavigate } from "@solidjs/router";
import * as R from "remeda";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { Input } from "~/components/Input";
import { FileSearch, Trash2 } from "~/components/icons/lucide";
import { Table } from "~/components/Table";
import { useUser } from "~/features/auth/core/user";
import { useExternalStore } from "~/hooks/useExternalStore";
import { type Match, useMatches } from "~/modules/page-routes/matches";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import * as SearchParams from "~/modules/search-params/search-params";
import * as BrowserState from "../../core/BrowserState";
import type { DevApp } from "../../dev-tools-types";
import { DevChip, DevDisclosure, OpenInEditor } from "../DevUi";
import { JsonTree } from "../JsonTree";
import styles from "./PageApp.module.css";

export const pageDevApp: DevApp = {
	id: "page",
	title: "Page",
	description:
		"What this page is made of: its routes, your roles, URL & storage",
	icon: () => <FileSearch />,
	size: "lg",
	Component: PageApp,
};

const PARAM_STATUS_TONE = {
	ok: "success",
	default: "neutral",
	redundant: "warning",
	"non-canonical": "info",
	invalid: "error",
} as const;

function PageApp() {
	return (
		<div class="stack md">
			<RoutesSection />
			<RolesSection />
			<UrlParamsSection />
			<StorageSection />
		</div>
	);
}

function RoutesSection() {
	const matches = useMatches();

	return (
		<SendouSection title="Matched routes">
			<div class="stack xs">
				<For each={matches()} keyed={(match) => match.id}>
					{(match) => (
						<span class={styles.routeName}>
							<Show when={routeModuleFile(match())} fallback={match().id}>
								{(file) => (
									<OpenInEditor file={file()}>{match().id}</OpenInEditor>
								)}
							</Show>
						</span>
					)}
				</For>
			</div>
		</SendouSection>
	);
}

function RolesSection() {
	const user = useUser();

	return (
		<SendouSection title="Your global roles">
			<p class="text-xs text-lighter">
				Checked with requireRole() / useHasRole(), independent of the
				permissions of single objects
			</p>
			<div class={styles.chips}>
				{user()?.plusTier ? (
					<DevChip tone="accent">+{user()?.plusTier}</DevChip>
				) : null}
				<For each={user()?.roles ?? []}>
					{(role) => <DevChip tone="info">{role}</DevChip>}
				</For>
				{!user() ? <DevChip>Logged out</DevChip> : null}
				{user() && user()?.roles.length === 0 && !user()?.plusTier ? (
					<DevChip>None</DevChip>
				) : null}
			</div>
		</SendouSection>
	);
}

type DescribedDefinition = ReturnType<
	typeof BrowserState.describeSearchParams
>["page"][number];

function UrlParamsSection() {
	const location = useLocation();
	const navigate = useNavigate();
	const matches = useMatches();
	const search = () => location.search;
	const [newKey, setNewKey] = createSignal("");
	const [newValue, setNewValue] = createSignal("");

	const readersVersion = useExternalStore(
		SearchParams.subscribeDevTools,
		SearchParams.devToolsSnapshot,
		SearchParams.devToolsSnapshot,
	);

	const described = createMemo(() => {
		readersVersion();
		const featureFolders = matches().flatMap((match) => {
			const folder = match.id.match(/^features\/([^/]+)\//)?.[1];
			return folder ? [`app/features/${folder}/`] : [];
		});

		return BrowserState.describeSearchParams({
			search: search(),
			definitions: SearchParams.definitionsForDevTools(),
			isPageSource: (source) =>
				featureFolders.some((folder) => source.startsWith(folder)),
		});
	});

	const setParam = (key: string, values: string[]) => {
		const next = new URLSearchParams(search());
		next.delete(key);
		for (const value of values) next.append(key, value);
		const nextSearch = next.toString();
		navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ""}`, {
			replace: true,
			scroll: false,
		});
	};

	return (
		<SendouSection title="Search params">
			<p class="text-xs text-lighter">
				Definitions this page reads, grouped by where they are declared. Click a
				value to edit it.
			</p>
			{described().unknownKeys.length > 0 ? (
				<Alert variation="WARNING" tiny>
					Not declared by any loaded definition:{" "}
					<For each={described().unknownKeys}>
						{(key) => (
							<span class="stack horizontal xxs items-center">
								<code>{key}</code>
								<SendouButton
									variant="minimal-destructive"
									size="miniscule"
									icon={<Trash2 />}
									aria-label={`Remove ${key}`}
									onClick={() => setParam(key, [])}
								/>
							</span>
						)}
					</For>
				</Alert>
			) : null}
			{described().page.length === 0 && described().shared.length === 0 ? (
				<p class="no-results">
					No search params definition is in use on this page
				</p>
			) : null}
			{described().page.length > 0 ? (
				<SearchParamsGroup
					title="This page"
					definitions={described().page}
					setParam={setParam}
				/>
			) : null}
			{described().shared.length > 0 ? (
				<SearchParamsGroup
					title="App-wide"
					definitions={described().shared}
					setParam={setParam}
				/>
			) : null}
			{described().unused.length > 0 ? (
				<DevDisclosure
					summary={
						<span class="text-xs">
							Not used by this page ({described().unused.length})
						</span>
					}
				>
					<p class="text-xs text-lighter">
						Loaded definitions of this page's features or declaring a param name
						of the URL, but no mounted component reads them
					</p>
					<For each={described().unused} keyed={definitionKey}>
						{(definition) => (
							<DefinitionParams definition={definition()} setParam={setParam} />
						)}
					</For>
				</DevDisclosure>
			) : null}
			<form
				class="stack horizontal sm"
				onSubmit={(event) => {
					event.preventDefault();
					if (!newKey().trim()) return;
					setParam(newKey().trim(), [newValue()]);
					setNewKey("");
					setNewValue("");
				}}
			>
				<Input
					placeholder="param"
					aria-label="Param name"
					value={newKey()}
					onChange={(event) => setNewKey(event.currentTarget.value)}
				/>
				<Input
					placeholder="value"
					aria-label="Param value"
					value={newValue()}
					onChange={(event) => setNewValue(event.currentTarget.value)}
				/>
				<SendouButton type="submit" variant="outlined">
					Set
				</SendouButton>
			</form>
		</SendouSection>
	);
}

function SearchParamsGroup(props: {
	title: string;
	definitions: DescribedDefinition[];
	setParam: (key: string, values: string[]) => void;
}) {
	return (
		<div class="stack sm">
			<h4 class={styles.groupTitle}>{props.title}</h4>
			<For each={props.definitions} keyed={definitionKey}>
				{(definition) => (
					<DefinitionParams
						definition={definition()}
						setParam={props.setParam}
					/>
				)}
			</For>
		</div>
	);
}

function DefinitionParams(props: {
	definition: DescribedDefinition;
	setParam: (key: string, values: string[]) => void;
}) {
	const fallbackName = () =>
		props.definition.source
			? fileBaseName(props.definition.source)
			: "Unknown module";

	return (
		<div class="stack xs">
			<div class={styles.definitionHeader}>
				<DefinitionName
					declaredAt={props.definition.declaredAt}
					fallback={fallbackName()}
				/>
				{props.definition.readers > 0 ? (
					<DevChip
						tone="success"
						title="Mounted components reading it through useSearchParamsTyped / useSearchParam"
					>
						{props.definition.readers}{" "}
						{props.definition.readers === 1 ? "reader" : "readers"}
					</DevChip>
				) : null}
				<Show when={props.definition.source}>
					{(source) => (
						<span class="ml-auto">
							<OpenInEditor file={source()}>{source()}</OpenInEditor>
						</span>
					)}
				</Show>
			</div>
			<Table noRowHover>
				<tbody>
					<For each={props.definition.params} keyed={(param) => param.key}>
						{(param) => (
							<ParamRow
								param={param()}
								onSet={(values) => props.setParam(param().key, values)}
							/>
						)}
					</For>
				</tbody>
			</Table>
		</div>
	);
}

/** The definition's variable name read from its served module, `…` while that loads . */
function DefinitionName(props: {
	declaredAt: DescribedDefinition["declaredAt"];
	fallback: string;
}) {
	const [moduleCode, setModuleCode] = createSignal<string | null>(null);

	onSettled(() => {
		const declaredAt = props.declaredAt;
		if (!declaredAt) {
			setModuleCode("");
			return;
		}

		let isCurrent = true;
		void fetchModuleCode(declaredAt.url).then((code) => {
			if (isCurrent) setModuleCode(code);
		});

		return () => {
			isCurrent = false;
		};
	});

	const name = () => {
		const code = moduleCode();
		if (code === null || !props.declaredAt) return null;

		return BrowserState.declaredName(code, props.declaredAt.line);
	};

	return (
		<code class={styles.definitionName}>
			{moduleCode() === null ? "…" : (name() ?? props.fallback)}
		</code>
	);
}

function ParamRow(props: {
	param: DescribedDefinition["params"][number];
	onSet: (values: string[]) => void;
}) {
	const [draft, setDraft] = createSignal<string | null>(null);
	const rawValue = () => props.param.raw[0] ?? "";

	const applyDraft = (value: string) => {
		if (value !== rawValue()) props.onSet(value === "" ? [] : [value]);
		setDraft(null);
	};

	return (
		<tr>
			<td class="whitespace-nowrap">
				<code>{props.param.key}</code>
			</td>
			<td>
				<DevChip tone={PARAM_STATUS_TONE[props.param.status]}>
					{props.param.status}
				</DevChip>
			</td>
			<td class="w-full">
				<Show
					when={draft() !== null}
					fallback={
						<button
							type="button"
							class={styles.valueButton}
							title="Click to edit the raw value, Enter or click away applies, Esc cancels"
							onClick={() => setDraft(rawValue())}
						>
							<code>{JSON.stringify(props.param.decoded)}</code>
							{props.param.raw.length > 0 && props.param.status !== "ok" ? (
								<span class="text-xxs text-lighter">
									{" "}
									from {JSON.stringify(props.param.raw.join("&"))}
								</span>
							) : null}
						</button>
					}
				>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							applyDraft(draft() ?? "");
						}}
					>
						<Input
							aria-label={`Raw value of ${props.param.key}`}
							value={draft() ?? ""}
							onChange={(event) => setDraft(event.currentTarget.value)}
							onKeyDown={(event) => {
								if (event.key !== "Escape") return;
								event.preventDefault();
								setDraft(null);
							}}
							onBlur={() => {
								const value = draft();
								if (value !== null) applyDraft(value);
							}}
							autoFocus
						/>
					</form>
				</Show>
			</td>
			<td>
				{props.param.raw.length > 0 ? (
					<SendouButton
						variant="minimal-destructive"
						size="miniscule"
						icon={<Trash2 />}
						aria-label={`Remove ${props.param.key}`}
						onClick={() => props.onSet([])}
					/>
				) : null}
			</td>
		</tr>
	);
}

function StorageSection() {
	const [version, setVersion] = createSignal(0);
	const described = createMemo(() => {
		version();

		return BrowserState.describeStorage({
			entries: PersistedState.rawEntriesForDevTools(),
			definitions: PersistedState.definitionsForDevTools(),
		});
	});

	const remove = (storage: "local" | "session", key: string) => {
		PersistedState.removeRawEntryForDevTools(storage, key);
		setVersion((count) => count + 1);
	};

	const clearAll = () => {
		for (const row of described().rows) {
			// keeps the dev tools' own settings
			if (row.key.startsWith("dev-")) continue;
			PersistedState.removeRawEntryForDevTools(row.storage, row.key);
		}
		window.location.reload();
	};

	return (
		<SendouSection
			title="Web storage"
			action={
				<SendouButton
					variant="outlined-destructive"
					size="miniscule"
					onClick={clearAll}
				>
					Clear all & reload
				</SendouButton>
			}
		>
			<p class="text-xs text-lighter">
				localStorage & sessionStorage entries and the persisted state
				definitions owning them
			</p>
			{described().rows.length === 0 ? (
				<p class="no-results">Nothing stored</p>
			) : (
				<Table noRowHover>
					<tbody>
						<For
							each={described().rows}
							keyed={(row) => `${row.storage} ${row.key}`}
						>
							{(row) => (
								<tr>
									<td class="whitespace-nowrap">
										<code>{row().key}</code>
										<span class="text-xxs text-lighter"> {row().storage}</span>
									</td>
									<td>
										<DevChip
											tone={
												row().status === "ok"
													? "success"
													: row().status === "malformed"
														? "error"
														: "neutral"
											}
											title={
												row().status === "unknown"
													? "No loaded definition owns this key"
													: row().status === "malformed"
														? "Fails to decode, the default applies"
														: undefined
											}
										>
											{row().status}
										</DevChip>
									</td>
									<td class={styles.storageValue}>
										{row().status === "ok" ? (
											<JsonTree value={row().decoded} openDepth={0} />
										) : (
											<code>
												{R.truncate(row().raw, 160, { omission: "…" })}
											</code>
										)}
									</td>
									<td>
										<SendouButton
											variant="minimal-destructive"
											size="miniscule"
											icon={<Trash2 />}
											aria-label={`Remove ${row().key}`}
											onClick={() => remove(row().storage, row().key)}
										/>
									</td>
								</tr>
							)}
						</For>
					</tbody>
				</Table>
			)}
			{described().unsetDefinitions.length > 0 ? (
				<p class="text-xs text-lighter">
					Using their default, nothing stored:{" "}
					{described()
						.unsetDefinitions.map((definition) =>
							BrowserState.definitionKey(definition),
						)
						.join(", ")}
				</p>
			) : null}
		</SendouSection>
	);
}

/** The module file of the route a match renders. */
function routeModuleFile(match: Match) {
	if (match.id === "root") return "app/App.tsx";
	if (!match.info || match.info.notFound) return null;

	return `app/${match.id}.tsx`;
}

const moduleCodeByUrl = new Map<string, Promise<string>>();

function fetchModuleCode(url: string) {
	let promise = moduleCodeByUrl.get(url);
	if (!promise) {
		promise = fetch(url)
			.then((response) => (response.ok ? response.text() : ""))
			.catch(() => "");
		moduleCodeByUrl.set(url, promise);
	}

	return promise;
}

function definitionKey(definition: DescribedDefinition) {
	return `${definition.source} ${definition.params.map((param) => param.key).join()}`;
}

function fileBaseName(path: string) {
	return (
		path
			.split("/")
			.at(-1)
			?.replace(/\.tsx?$/, "") ?? path
	);
}
