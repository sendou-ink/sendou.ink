// twin-of: ScenariosApp.tsx@89fa5cc27a60
import { createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouLabel } from "~/components/elements/Label";
import { SendouSection } from "~/components/elements/Section";
import { SendouSwitch } from "~/components/elements/Switch";
import { Input } from "~/components/Input";
import { Play, Search, WandSparkles, X } from "~/components/icons/lucide";
import { useFetcher } from "~/glue/fetcher";
import {
	usePersistedMapState,
	usePersistedState,
} from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { postDev } from "../../core/dev-api";
import {
	scenarioFilterPersisted,
	scenarioLogInPersisted,
	scenarioParamsPersisted,
} from "../../dev-tools-persisted";
import type { DevApp } from "../../dev-tools-types";
import { DEV_SCENARIOS_URL } from "../../dev-tools-urls";
import type {
	DevScenarioActionData,
	DevScenariosLoaderData,
} from "../../routes/dev.scenarios";
import { CopyButton } from "../DevUi";
import styles from "./ScenariosApp.module.css";

export const scenariosDevApp: DevApp = {
	id: "scenarios",
	title: "Scenarios",
	description: "Build a ready-made state out of fresh users and jump in",
	icon: () => <WandSparkles />,
	size: "md",
	Component: ScenariosApp,
};

type ScenarioListItem = DevScenariosLoaderData["scenarios"][number];
type ParamValues = Record<string, string | number>;

function ScenariosApp() {
	const fetcher = useFetcher<DevScenariosLoaderData>();
	const [filter, setFilter] = usePersistedState(scenarioFilterPersisted);
	let filterInput: HTMLInputElement | undefined;
	const [logIn, setLogIn] = usePersistedState(scenarioLogInPersisted);
	const [runningId, setRunningId] = createSignal<string | null>(null);
	const [error, setError] = createSignal<{ id: string; message: string }>();

	onSettled(() => {
		void fetcher.load(DEV_SCENARIOS_URL);
	});

	const run = async (scenario: ScenarioListItem, params: ParamValues) => {
		setRunningId(scenario.id);
		setError(undefined);

		const result = await postDev<DevScenarioActionData>(DEV_SCENARIOS_URL, {
			scenarioId: scenario.id,
			params,
		});
		if (!result.ok) {
			setRunningId(null);
			setError({ id: scenario.id, message: result.error });
			return;
		}

		// a full page load, the root loader has to see who is logged in now
		window.location.assign(logIn() ? result.data.logInUrl : result.data.path);
	};

	const scenarios = () => {
		const query = filter().trim().toLowerCase();

		return (fetcher.data()?.scenarios ?? []).filter((scenario) =>
			`${scenario.title} ${scenario.description} ${scenario.category} ${scenario.id}`
				.toLowerCase()
				.includes(query),
		);
	};
	const categories = () => [
		...new Set(scenarios().map((scenario) => scenario.category)),
	];

	return (
		<Show when={fetcher.data()}>
			<div class="stack md">
				<div class={styles.controls}>
					<Input
						class={styles.filter}
						placeholder="Filter scenarios"
						aria-label="Filter scenarios"
						value={filter()}
						onChange={(event) => setFilter(event.currentTarget.value)}
						ref={(el) => {
							filterInput = el;
						}}
						icon={
							<>
								{filter() ? (
									<button
										type="button"
										class={styles.clearButton}
										aria-label="Clear filter"
										onClick={() => {
											setFilter("");
											filterInput?.focus();
										}}
									>
										<X />
									</button>
								) : null}
								<Search />
							</>
						}
						autoFocus
					/>
					<SendouSwitch isSelected={logIn()} onChange={setLogIn} size="small">
						Log in as its user
					</SendouSwitch>
				</div>

				{categories().length === 0 ? (
					<p class="no-results">No scenario matches "{filter()}"</p>
				) : null}

				<For each={categories()}>
					{(category) => (
						<div class="stack sm">
							<Divider smallText>{category}</Divider>
							<For
								each={scenarios().filter(
									(scenario) => scenario.category === category,
								)}
								keyed={(scenario) => scenario.id}
							>
								{(scenario) => (
									<ScenarioCard
										scenario={scenario()}
										isRunning={runningId() === scenario().id}
										isDisabled={runningId() !== null}
										error={
											error()?.id === scenario().id
												? (error()?.message ?? null)
												: null
										}
										onRun={(params) => run(scenario(), params)}
									/>
								)}
							</For>
						</div>
					)}
				</For>
			</div>
		</Show>
	);
}

function ScenarioCard(props: {
	scenario: ScenarioListItem;
	isRunning: boolean;
	isDisabled: boolean;
	error: string | null;
	onRun: (params: ParamValues) => void;
}) {
	const id = createUniqueId();
	const storedParamsById = usePersistedMapState(scenarioParamsPersisted);
	const params = (): ParamValues => {
		const storedParams = storedParamsById()[props.scenario.id];

		return Object.fromEntries(
			props.scenario.params.map((param) => [
				param.key,
				storedParams?.[param.key] ?? param.default,
			]),
		);
	};

	const setParam = (key: string, value: string | number) =>
		PersistedState.writeMapEntry(scenarioParamsPersisted, props.scenario.id, {
			...params(),
			[key]: value,
		});

	const cliCommand = () =>
		[
			`pnpm run dev:tools scenario ${props.scenario.id}`,
			...props.scenario.params
				.filter((param) => params()[param.key] !== param.default)
				.map((param) => `--${param.key}=${params()[param.key]}`),
		].join(" ");

	return (
		<SendouSection
			title={props.scenario.title}
			action={
				<div class="stack horizontal xs items-center">
					<CopyButton text={cliCommand()} label={`Copy CLI: ${cliCommand()}`} />
					<SendouButton
						size="small"
						icon={<Play />}
						isPending={props.isRunning}
						isDisabled={props.isDisabled && !props.isRunning}
						onClick={() => props.onRun(params())}
					>
						Run
					</SendouButton>
				</div>
			}
		>
			<p class="text-xs text-lighter">{props.scenario.description}</p>
			{props.scenario.params.length > 0 ? (
				<div class={styles.params}>
					<For each={props.scenario.params}>
						{(param) => {
							const inputId = `${id}-${param.key}`;

							return (
								<div>
									<SendouLabel for={inputId}>{param.label}</SendouLabel>
									{param.kind === "select" ? (
										<select
											id={inputId}
											value={params()[param.key]}
											onChange={(event) =>
												setParam(param.key, event.currentTarget.value)
											}
										>
											<For each={param.options}>
												{(option) => (
													<option
														value={option.value}
														selected={option.value === params()[param.key]}
													>
														{option.label}
													</option>
												)}
											</For>
										</select>
									) : (
										<Input
											id={inputId}
											type="number"
											class={styles.numberInput}
											min={param.min}
											max={param.max}
											value={String(params()[param.key])}
											onChange={(event) => {
												const value = event.currentTarget.valueAsNumber;
												if (Number.isInteger(value)) setParam(param.key, value);
											}}
										/>
									)}
								</div>
							);
						}}
					</For>
				</div>
			) : null}
			{props.error ? (
				<Alert variation="ERROR" tiny>
					{props.error}
				</Alert>
			) : null}
		</SendouSection>
	);
}
