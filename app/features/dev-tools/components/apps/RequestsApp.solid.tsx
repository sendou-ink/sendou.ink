// twin-of: RequestsApp.tsx@716ccc0a9f52
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	ArrowLeft,
	Database,
	Pause,
	Play,
	Trash2,
} from "~/components/icons/lucide";
import { Table } from "~/components/Table";
import { useFetcher } from "~/glue/fetcher";
import { postDev } from "../../core/dev-api";
import type { RequestKind } from "../../core/RequestLog.server";
import type { DevApp } from "../../dev-tools-types";
import { DEV_REQUESTS_URL, devRequestUrl } from "../../dev-tools-urls";
import type { DevRequestsLoaderData } from "../../routes/dev.requests";
import type { DevRequestLoaderData } from "../../routes/dev.requests.$id";
import { CopyButton, DevChip } from "../DevUi";
import styles from "./RequestsApp.module.css";

export const requestsDevApp: DevApp = {
	id: "requests",
	title: "Requests",
	description: "The latest requests the server handled and their SQL",
	icon: () => <Database />,
	size: "lg",
	Component: RequestsApp,
};

const POLL_INTERVAL_MS = 2000;
const SLOW_REQUEST_MS = 200;
const SLOW_QUERY_MS = 10;

const KIND_FILTERS = [
	{ key: "all", label: "All" },
	{ key: "document", label: "Document" },
	{ key: "data", label: "Data" },
	{ key: "action", label: "Action" },
	{ key: "resource", label: "Resource" },
] as const satisfies ReadonlyArray<{ key: RequestKind | "all"; label: string }>;

const KIND_TONE = {
	document: "info",
	data: "success",
	action: "accent",
	resource: "neutral",
} as const;

function RequestsApp() {
	const [selectedId, setSelectedId] = createSignal<number | null>(null);

	return (
		<Show
			when={selectedId()}
			keyed
			fallback={<RequestList onSelect={setSelectedId} />}
		>
			{(id) => <RequestDetails id={id} onBack={() => setSelectedId(null)} />}
		</Show>
	);
}

function RequestList(props: { onSelect: (id: number) => void }) {
	const fetcher = useFetcher<DevRequestsLoaderData>();
	const [isPaused, setIsPaused] = createSignal(false);
	const [kind, setKind] =
		createSignal<(typeof KIND_FILTERS)[number]["key"]>("all");
	const [onlyRepeated, setOnlyRepeated] = createSignal(false);

	createEffect(isPaused, (paused) => {
		void fetcher.load(DEV_REQUESTS_URL);
		if (paused) return;

		const interval = window.setInterval(
			() => void fetcher.load(DEV_REQUESTS_URL),
			POLL_INTERVAL_MS,
		);
		return () => window.clearInterval(interval);
	});

	const requests = () =>
		(fetcher.data()?.requests ?? []).filter(
			(request) =>
				(kind() === "all" || request.kind === kind()) &&
				(!onlyRepeated() || request.mostRepeatedCount !== null),
		);

	return (
		<Show when={fetcher.data()}>
			{(data) => (
				<div class="stack md">
					<div class={styles.toolbar}>
						<SendouChipRadioGroup>
							<For each={KIND_FILTERS}>
								{(filter) => (
									<SendouChipRadio
										name="request-kind"
										value={filter.key}
										checked={kind() === filter.key}
										onChange={() => setKind(filter.key)}
									>
										{filter.label}
									</SendouChipRadio>
								)}
							</For>
						</SendouChipRadioGroup>
						<div class="stack horizontal sm items-center">
							<SendouSwitch
								isSelected={onlyRepeated()}
								onChange={setOnlyRepeated}
								size="small"
							>
								N+1 suspects
							</SendouSwitch>
							<SendouButton
								variant="outlined"
								size="small"
								icon={isPaused() ? <Play /> : <Pause />}
								onClick={() => setIsPaused(!isPaused())}
							>
								{isPaused() ? "Resume" : "Pause"}
							</SendouButton>
							<SendouButton
								variant="outlined"
								size="small"
								icon={<Trash2 />}
								onClick={async () => {
									await postDev(DEV_REQUESTS_URL);
									void fetcher.load(DEV_REQUESTS_URL);
								}}
							>
								Clear
							</SendouButton>
						</div>
					</div>

					{requests().length === 0 ? (
						<p class="no-results">
							{data().requests.length === 0
								? "No requests yet, navigate around the site"
								: "No request matches the filters"}
						</p>
					) : (
						<Table>
							<thead>
								<tr>
									<th>Request</th>
									<th class={styles.number}>Status</th>
									<th class={styles.number}>Time</th>
									<th class={styles.number}>Queries</th>
									<th class={styles.number}>SQL time</th>
								</tr>
							</thead>
							<tbody>
								<For each={requests()} keyed={(request) => request.id}>
									{(request) => (
										<tr
											class={styles.row}
											onClick={() => props.onSelect(request().id)}
										>
											<td
												class={styles.path}
												title={
													request().routeId
														? `${request().path} (${request().routeId})`
														: request().path
												}
											>
												<DevChip tone={KIND_TONE[request().kind]}>
													{request().kind === "action"
														? request().method
														: request().kind}
												</DevChip>{" "}
												<code>{request().path}</code>
												{request().routeId ? (
													<span class="text-xxs text-lighter">
														{" "}
														{request().routeId}
													</span>
												) : null}
											</td>
											<td
												class={[
													styles.number,
													{
														"text-error": (request().status ?? 0) >= 400,
													},
												]}
											>
												{request().status ?? "…"}
											</td>
											<td
												class={[
													styles.number,
													{
														"text-warning":
															(request().durationMs ?? 0) >= SLOW_REQUEST_MS,
													},
												]}
											>
												{formatMs(request().durationMs)}
											</td>
											<td class={styles.number}>
												{request().mostRepeatedCount ? (
													<DevChip
														tone="warning"
														title={`One statement ran ${request().mostRepeatedCount} times`}
													>
														×{request().mostRepeatedCount}
													</DevChip>
												) : null}{" "}
												{request().errorCount > 0 ? (
													<DevChip tone="error">
														{request().errorCount} failed
													</DevChip>
												) : null}{" "}
												{request().queryCount}
											</td>
											<td class={[styles.number, "text-lighter"]}>
												{formatMs(request().queryDurationMs)}
											</td>
										</tr>
									)}
								</For>
							</tbody>
						</Table>
					)}
				</div>
			)}
		</Show>
	);
}

function RequestDetails(props: { id: number; onBack: () => void }) {
	const fetcher = useFetcher<DevRequestLoaderData>();

	createEffect(
		() => props.id,
		(id) => {
			void fetcher.load(devRequestUrl(id));
		},
	);

	const back = () => (
		<SendouButton
			variant="minimal"
			size="small"
			icon={<ArrowLeft />}
			onClick={props.onBack}
		>
			All requests
		</SendouButton>
	);

	return (
		<Show
			when={fetcher.data()}
			fallback={
				fetcher.state() === "idle" ? (
					<div class="stack md items-start">
						{back()}
						<p class="no-results">
							No longer in the log, it keeps the latest 100 requests
						</p>
					</div>
				) : null
			}
		>
			{(data) => (
				<RequestDetailsContent
					request={data().request}
					repeatedQueries={data().repeatedQueries}
					back={back()}
				/>
			)}
		</Show>
	);
}

function RequestDetailsContent(props: {
	request: DevRequestLoaderData["request"];
	repeatedQueries: DevRequestLoaderData["repeatedQueries"];
	back: JSX.Element;
}) {
	const queryTotalMs = () =>
		props.request.queries.reduce((total, query) => total + query.durationMs, 0);

	return (
		<div class="stack md">
			<div class={styles.toolbar}>
				{props.back}
				<CopyButton
					text={props.request.queries
						.map(
							(query) => `${query.sql}; -- ${JSON.stringify(query.parameters)}`,
						)
						.join("\n")}
					label="Copy every query"
				/>
			</div>

			<code>
				{props.request.method} {props.request.path}
			</code>
			{props.request.routeId ? (
				<span class="text-xs text-lighter">
					Server function of <code>{props.request.routeId}</code>
				</span>
			) : null}
			<div class={styles.stats}>
				<Stat label="Status" value={String(props.request.status ?? "…")} />
				<Stat label="Total" value={formatMs(props.request.durationMs)} />
				<Stat
					label="Queries"
					value={String(
						props.request.queries.length + props.request.droppedQueryCount,
					)}
				/>
				<Stat label="SQL time" value={formatMs(queryTotalMs())} />
			</div>

			{props.repeatedQueries.length > 0 ? (
				<Alert variation="WARNING" tiny>
					<div class="stack xs">
						<b>Repeated statements, an N+1?</b>
						<For each={props.repeatedQueries}>
							{(query) => (
								<div class="stack horizontal sm">
									<b>×{query.count}</b>
									<code>{query.sql}</code>
								</div>
							)}
						</For>
					</div>
				</Alert>
			) : null}

			{props.request.queries.length === 0 ? (
				<p class="no-results">No queries</p>
			) : null}
			<ol class={styles.queries}>
				<For each={props.request.queries}>
					{(query, index) => (
						<li class={styles.query}>
							<div class="stack horizontal sm items-center text-xs">
								<span class="text-lighter">#{index() + 1}</span>
								<span
									class={[
										"font-semi-bold",
										{ "text-warning": query.durationMs >= SLOW_QUERY_MS },
									]}
								>
									{formatMs(query.durationMs)}
								</span>
								<CopyButton text={query.sql} label="Copy SQL" />
							</div>
							<code class={styles.sql}>{query.sql}</code>
							{query.parameters.length > 0 ? (
								<code class={[styles.sql, "text-lighter"]}>
									{JSON.stringify(query.parameters)}
								</code>
							) : null}
							{query.error ? (
								<code class={[styles.sql, "text-error"]}>{query.error}</code>
							) : null}
						</li>
					)}
				</For>
			</ol>
			{props.request.droppedQueryCount > 0 ? (
				<span class="text-warning text-xs">
					…and {props.request.droppedQueryCount} more not kept
				</span>
			) : null}
		</div>
	);
}

function Stat(props: { label: string; value: string }) {
	return (
		<div class={styles.stat}>
			<span class="text-lg font-semi-bold">{props.value}</span>
			<span class="text-xs text-lighter">{props.label}</span>
		</div>
	);
}

function formatMs(ms: number | null) {
	if (ms === null) return "…";
	if (ms < 10) return `${ms.toFixed(1)}ms`;

	return `${Math.round(ms)}ms`;
}
