// twin-of: PageApp.tsx@61e0a80b18d5
import { useLocation, useNavigate } from "@solidjs/router";
import * as R from "remeda";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Input } from "~/components/Input";
import { Check, FileSearch, Trash2, X } from "~/components/icons/lucide";
import { Table } from "~/components/Table";
import { useUser } from "~/features/auth/core/user";
import { useFetcher } from "~/glue/fetcher";
import { type Match, useMatches } from "~/glue/matches";
import { useExternalStore } from "~/hooks/useExternalStore";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import * as SearchParams from "~/modules/search-params/search-params";
import * as BrowserState from "../../core/BrowserState";
import * as PageInspection from "../../core/PageInspection";
import type { DevApp } from "../../dev-tools-types";
import { devUsersUrl } from "../../dev-tools-urls";
import type { DevUsersLoaderData } from "../../routes/dev.users";
import { CopyButton, DevChip, DevDisclosure, OpenInEditor } from "../DevUi";
import { JsonTree } from "../JsonTree";
import styles from "./PageApp.module.css";

export const pageDevApp: DevApp = {
	id: "page",
	title: "Page",
	description:
		"What this page is made of: loader data, permissions, URL & storage",
	icon: () => <FileSearch />,
	size: "lg",
	Component: PageApp,
};

const LARGE_ROUTE_DATA_BYTES = 50 * 1024;

const PARAM_STATUS_TONE = {
	ok: "success",
	default: "neutral",
	redundant: "warning",
	"non-canonical": "info",
	invalid: "error",
} as const;

function PageApp() {
	return (
		<SendouTabs defaultSelectedKey="data" padded={false}>
			<SendouTabList>
				<SendouTab id="data">Loader data</SendouTab>
				<SendouTab id="permissions">Permissions</SendouTab>
				<SendouTab id="state">URL & storage</SendouTab>
			</SendouTabList>
			<SendouTabPanel id="data" class={styles.panel}>
				<LoaderDataTab />
			</SendouTabPanel>
			<SendouTabPanel id="permissions" class={styles.panel}>
				<PermissionsTab />
			</SendouTabPanel>
			<SendouTabPanel id="state" class={styles.panel}>
				<div class="stack md">
					<UrlParamsSection />
					<StorageSection />
				</div>
			</SendouTabPanel>
		</SendouTabs>
	);
}

function LoaderDataTab() {
	const matches = useMatches();
	const routes = createMemo(() =>
		matches().map((match) => ({
			id: match.id,
			file: routeModuleFile(match),
			data: match.loaderData,
			bytes: PageInspection.jsonByteSize(match.loaderData),
		})),
	);
	const totalBytes = () =>
		routes().reduce((sum, route) => sum + route.bytes, 0);

	return (
		<div class="stack sm">
			<p class="text-xs text-lighter">
				{routes().length} matched routes,{" "}
				{PageInspection.formatBytes(totalBytes())} of loader data as JSON
			</p>
			<For each={routes()} keyed={(route) => route.id}>
				{(route) => (
					<div class={styles.card}>
						<DevDisclosure
							summary={
								<span class={styles.routeSummary}>
									<RouteName id={route().id} file={route().file} />
									<DevChip
										tone={
											route().bytes > LARGE_ROUTE_DATA_BYTES
												? "warning"
												: "neutral"
										}
									>
										{PageInspection.formatBytes(route().bytes)}
									</DevChip>
								</span>
							}
						>
							{route().data === undefined ? (
								<span class="text-xs text-lighter">No loader</span>
							) : (
								<>
									<div class="stack items-end">
										<CopyButton
											text={JSON.stringify(route().data, null, 2)}
											label="Copy as JSON"
										/>
									</div>
									<JsonTree value={route().data} />
								</>
							)}
						</DevDisclosure>
					</div>
				)}
			</For>
		</div>
	);
}

function RouteName(props: { id: string; file: string | null }) {
	return (
		<span class={styles.routeName}>
			<Show when={props.file} fallback={props.id}>
				{(file) => <OpenInEditor file={file()}>{props.id}</OpenInEditor>}
			</Show>
		</span>
	);
}

function PermissionsTab() {
	const user = useUser();
	const matches = useMatches();
	const found = createMemo(() =>
		matches().flatMap((match) =>
			PageInspection.findPermissions(match.loaderData).map((entry) => ({
				...entry,
				routeId: match.id,
			})),
		),
	);

	const userIdsKey = createMemo(() =>
		[
			...new Set(
				found().flatMap((entry) => Object.values(entry.permissions).flat()),
			),
		]
			.sort((a, b) => a - b)
			.join(","),
	);
	const fetcher = useFetcher<DevUsersLoaderData>();

	createEffect(userIdsKey, (key) => {
		if (key) void fetcher.load(devUsersUrl(key.split(",").map(Number)));
	});

	const userById = createMemo(
		() => new Map(fetcher.data()?.users.map((row) => [row.id, row])),
	);

	return (
		<div class="stack md">
			<SendouSection title="Your global roles">
				<p class="text-xs text-lighter">
					Checked with requireRole() / useHasRole(), independent of the objects
					below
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

			<SendouSection title="Per-object permissions">
				<p class="text-xs text-lighter">
					Every permissions object in this page's loader data. Admins bypass
					them in production only. Not listed: grants open to a class of users
					and checks on derived state, see docs/dev/permissions.md.
				</p>
				{found().length === 0 ? (
					<p class="no-results">
						No permissions objects in this page's loader data
					</p>
				) : null}
				<For each={found()} keyed={(entry) => `${entry.routeId} ${entry.path}`}>
					{(entry) => (
						<div class="stack xs">
							<div class="stack horizontal sm items-center flex-wrap">
								<code>{entry().path}</code>
								{entry().label ? <DevChip>{entry().label}</DevChip> : null}
								<span class="text-xxs text-lighter ml-auto">
									{entry().routeId}
								</span>
							</div>
							<Table noRowHover>
								<tbody>
									<For each={Object.entries(entry().permissions)}>
										{([name, ids]) => (
											<tr>
												<td>
													<span class={styles.permissionName}>
														{hasPermission(user()?.id, ids) ? (
															<Check
																class="text-success small-icon"
																aria-label="You have it"
															/>
														) : (
															<X
																class="text-lighter small-icon"
																aria-label="You lack it"
															/>
														)}
														<code>{name}</code>
													</span>
												</td>
												<td class="w-full">
													{ids.length === 0 ? (
														<span class="text-lighter">Nobody</span>
													) : (
														<div class={styles.chips}>
															<For each={ids}>
																{(id) => (
																	<DevChip
																		tone={
																			id === user()?.id ? "success" : "neutral"
																		}
																	>
																		<Show when={userById().get(id)}>
																			{(holder) => (
																				<Avatar user={holder()} size="xxxs" />
																			)}
																		</Show>
																		{"\u00a0"}
																		{userById().get(id)?.username ?? "User"}
																		{` #${id}`}
																	</DevChip>
																)}
															</For>
														</div>
													)}
												</td>
											</tr>
										)}
									</For>
								</tbody>
							</Table>
						</div>
					)}
				</For>
			</SendouSection>
		</div>
	);
}

type DescribedDefinition = ReturnType<
	typeof BrowserState.describeSearchParams
>["page"][number];

function UrlParamsSection() {
	const location = useLocation();
	const navigate = useNavigate();
	const matches = useMatches();
	// every search params write is a router navigation in the Solid build, none goes around it with `replaceState`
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
		const routeLoaderSearchKeys = matches().flatMap((match) => {
			const routeSearch = match.info?.search;
			return typeof routeSearch === "object" ? [routeSearch.keys] : [];
		});

		return BrowserState.describeSearchParams({
			search: search(),
			definitions: SearchParams.definitionsForDevTools(),
			isPageSource: (source) =>
				featureFolders.some((folder) => source.startsWith(folder)),
			// a route's loader reading a definition's params is declared as `searchKeys(definition)` in `routes.solid.ts`
			isRouteRevalidator: (definition) => {
				const loaderKeys = definition.keys.filter(
					(key) => definition.shape[key].loader,
				);

				return (
					loaderKeys.length > 0 &&
					routeLoaderSearchKeys.some((keys) => R.isDeepEqual(keys, loaderKeys))
				);
			},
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
						of the URL, but no mounted component reads them and no matched route
						revalidates by them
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
				{props.definition.revalidatesRoute ? (
					<DevChip
						tone="info"
						title="A matched route exports its shouldRevalidate, loader params rerun the loader"
					>
						route loader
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

/** The definition's variable name read from its served module, `…` while that loads (React's Suspense fallback). */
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
				{props.param.isLoaderParam ? (
					<span class="text-xxs text-lighter" title="Changing it runs loaders">
						{" "}
						loader
					</span>
				) : null}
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

function hasPermission(userId: number | undefined, ids: number[]) {
	return userId !== undefined && ids.includes(userId);
}

/** The module of the route as the Solid build renders it: the twin of a ported page, the original of a placeholder. */
function routeModuleFile(match: Match) {
	if (match.id === "root") return "app/App.solid.tsx";
	if (!match.info || match.info.notFound) return null;

	return match.info.module
		? `app/${match.id}.solid.tsx`
		: `app/${match.id}.tsx`;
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
