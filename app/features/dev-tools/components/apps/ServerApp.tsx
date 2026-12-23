import { revalidate } from "@solidjs/router";
import { createSignal, For, onFlush, onSettled, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { SendouSwitch } from "~/components/elements/Switch";
import { Database, Play, RefreshCw, Server } from "~/components/icons/lucide";
import { postDev } from "../../core/dev-api";
import { useDevData } from "../../dev-tools-hooks";
import type { DEV_SWITCHES } from "../../dev-tools-schemas";
import type { DevApp } from "../../dev-tools-types";
import { DEV_SERVER_URL } from "../../dev-tools-urls";
import type {
	DevServerChangeResponse,
	DevServerResponse,
} from "../../routes/dev.server";
import { DevChip } from "../DevUi";
import styles from "./ServerApp.module.css";

export const serverDevApp: DevApp = {
	id: "server",
	title: "Server",
	description: "Database, switches, caches and routines of this dev server",
	icon: () => <Server />,
	size: "md",
	Component: ServerApp,
};

type RoutineResult =
	| { status: "running" }
	| { status: "done"; ok: boolean; durationMs: number }
	| { status: "failed"; error: string };

const SWITCHES: Array<{
	key: (typeof DEV_SWITCHES)[number];
	label: string;
	description: string;
}> = [
	{
		key: "seasonEnded",
		label: "Season ended",
		description:
			"Seasons.current() resolves to null for now, as between two seasons",
	},
	{
		key: "plusVotingActive",
		label: "Plus voting active",
		description:
			"isVotingActive() is true, as during the monthly voting (locks new suggestions)",
	},
	{
		key: "slowLoaders",
		label: "Slow loaders",
		description:
			"Every loader request (page loads, navigations, revalidations, resource routes) waits 2.5s before it runs",
	},
	{
		key: "slowMutations",
		label: "Slow mutations",
		description:
			"Every mutation and action call waits 2.5s before it runs, for testing optimistic updates and pending states",
	},
];

function ServerApp() {
	const dev = useDevData<DevServerResponse>();
	const [pending, setPending] = createSignal<string | null>(null);
	const [message, setMessage] = createSignal<{
		isError: boolean;
		text: string;
	}>();
	const [isConfirmingReseed, setIsConfirmingReseed] = createSignal(false);
	const [routineResults, setRoutineResults] = createSignal<
		Record<string, RoutineResult>
	>({});

	onSettled(() => {
		void dev.load(DEV_SERVER_URL);
	});

	const act = async (
		key: string,
		body: unknown,
		describeSuccess: (result: DevServerChangeResponse) => string,
	) => {
		setPending(key);
		setMessage(undefined);
		const result = await postDev<DevServerChangeResponse>(DEV_SERVER_URL, body);
		// shown now, not held until the page's revalidation below lands
		onFlush(() => {
			setPending(null);
			setMessage(
				result.ok
					? { isError: false, text: describeSuccess(result.data) }
					: { isError: true, text: result.error },
			);
		});
		void dev.load(DEV_SERVER_URL);

		if (!result.ok) return false;
		// what the page shows may depend on what just changed
		void revalidate();
		return true;
	};

	const runRoutine = async (name: string) => {
		setRoutineResults((results) => ({
			...results,
			[name]: { status: "running" },
		}));
		const result = await postDev<DevServerChangeResponse>(DEV_SERVER_URL, {
			_action: "RUN_ROUTINE",
			name,
		});
		onFlush(() =>
			setRoutineResults((results) => ({
				...results,
				[name]: result.ok
					? {
							status: "done",
							ok: result.data.ok,
							durationMs: result.data.durationMs ?? 0,
						}
					: { status: "failed", error: result.error },
			})),
		);
		if (result.ok) void revalidate();
	};

	return (
		<Show when={dev.data()}>
			{(data) => (
				<div class="stack md">
					<Show when={message()}>
						{(shownMessage) => (
							<Alert
								variation={shownMessage().isError ? "ERROR" : "SUCCESS"}
								tiny
							>
								{shownMessage().text}
							</Alert>
						)}
					</Show>

					<SendouSection
						title="Database"
						icon={Database}
						action={
							isConfirmingReseed() ? (
								<div class="stack horizontal xs items-center">
									<span class="text-xs text-error">Wipes every row, sure?</span>
									<SendouButton
										variant="minimal"
										size="miniscule"
										onClick={() => setIsConfirmingReseed(false)}
									>
										Cancel
									</SendouButton>
									<SendouButton
										variant="destructive"
										size="miniscule"
										isPending={pending() === "reseed"}
										onClick={async () => {
											const ok = await act(
												"reseed",
												{ _action: "RESEED" },
												(result) => `Reseeded in ${seconds(result.durationMs)}`,
											);
											setIsConfirmingReseed(false);
											// the users and ids of the old data are gone
											if (ok) window.location.assign("/");
										}}
									>
										Wipe & reseed
									</SendouButton>
								</div>
							) : (
								<SendouButton
									variant="outlined-destructive"
									size="miniscule"
									isDisabled={!data().database.isReseedable}
									title={
										data().database.isReseedable
											? "Replaces all data with a fresh dev seed"
											: "Only db.sqlite3 can be reseeded from here"
									}
									onClick={() => setIsConfirmingReseed(true)}
								>
									Reseed
								</SendouButton>
							)
						}
					>
						<div class="stack horizontal sm items-center">
							<code class="font-bold">{data().database.file}</code>
							{data().database.isReseedable ? (
								<DevChip tone="success">dev database</DevChip>
							) : (
								<DevChip tone="warning">not the dev database</DevChip>
							)}
						</div>
						<p class="text-xs text-lighter">
							Web push is{" "}
							{data().webPushEnabled ? "configured" : "not configured"}. Nothing
							started from the dev tools ever sends one, so real devices can't
							be notified even on a copy of production data.
						</p>
					</SendouSection>

					<SendouSection title="Switches">
						<p class="text-xs text-lighter">
							In-memory overrides of this server process, gone on restart
						</p>
						<For each={SWITCHES}>
							{(devSwitch) => (
								<div class={styles.switchRow}>
									<SendouSwitch
										isSelected={data().switches[devSwitch.key]}
										isDisabled={pending() === devSwitch.key}
										onChange={(value) =>
											act(
												devSwitch.key,
												{ _action: "SET_SWITCH", switch: devSwitch.key, value },
												() => `${devSwitch.label} ${value ? "on" : "off"}`,
											)
										}
										size="small"
									>
										{devSwitch.label}
									</SendouSwitch>
									<p class="text-xs text-lighter">{devSwitch.description}</p>
								</div>
							)}
						</For>
					</SendouSection>

					<SendouSection
						title="Caches"
						action={
							<SendouButton
								variant="outlined"
								size="miniscule"
								icon={<RefreshCw />}
								isPending={pending() === "caches"}
								onClick={() =>
									act(
										"caches",
										{ _action: "REFRESH_CACHES" },
										(result) =>
											`Caches refreshed in ${seconds(result.durationMs)}`,
									)
								}
							>
								Refresh
							</SendouButton>
						}
					>
						<p class="text-xs text-lighter">
							In-process caches (tournaments, SendouQ, user cards, banned
							users…). Refresh after editing the database by hand.
						</p>
					</SendouSection>

					<SendouSection title="Routines">
						<p class="text-xs text-lighter">
							Cron jobs, run now instead of waiting for their schedule. Failures
							are logged in the terminal.
						</p>
						<For each={data().routineSchedules}>
							{(schedule) => (
								<div class="stack xxs">
									<h4 class="text-xxs text-lighter text-uppercase font-semi-bold">
										{schedule.schedule}
									</h4>
									<For each={schedule.names}>
										{(name) => (
											<div class={styles.routine}>
												<code class="text-xs">{name}</code>
												<RoutineResultChip result={routineResults()[name]} />
												<SendouButton
													variant="minimal"
													size="miniscule"
													icon={<Play />}
													aria-label={`Run ${name}`}
													isPending={
														routineResults()[name]?.status === "running"
													}
													onClick={() => runRoutine(name)}
												/>
											</div>
										)}
									</For>
								</div>
							)}
						</For>
					</SendouSection>
				</div>
			)}
		</Show>
	);
}

function RoutineResultChip(props: { result?: RoutineResult }) {
	const finished = () =>
		props.result && props.result.status !== "running" ? props.result : null;

	return (
		<Show when={finished()} keyed>
			{(result) =>
				result.status === "failed" ? (
					<DevChip tone="error">{result.error}</DevChip>
				) : result.status === "done" && result.ok ? (
					<DevChip tone="success">ok · {seconds(result.durationMs)}</DevChip>
				) : (
					<DevChip tone="error">threw, see terminal</DevChip>
				)
			}
		</Show>
	);
}

function seconds(ms: number | null) {
	if (ms === null) return "";

	return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}
