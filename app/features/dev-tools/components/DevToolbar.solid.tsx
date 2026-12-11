// twin-of: DevToolbar.tsx@8d0817b775cf
import type { JSX } from "@solidjs/web";
import { createSignal, For, onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Moon, Sun, SunMoon, WandSparkles, X } from "~/components/icons/lucide";
import { Theme, useTheme } from "~/features/theme/core/provider";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { devToolbarPersisted } from "../dev-tools-persisted";
import type { DevApp } from "../dev-tools-types";
import { eventsDevApp } from "./apps/EventsApp";
import { identityDevApp } from "./apps/IdentityApp";
import { linksDevApp } from "./apps/LinksApp";
import { pageDevApp } from "./apps/PageApp";
import { requestsDevApp } from "./apps/RequestsApp";
import { scenariosDevApp } from "./apps/ScenariosApp";
import { serverDevApp } from "./apps/ServerApp";
import { triggersDevApp } from "./apps/TriggersApp";
import { warningsDevApp } from "./apps/WarningsApp";
import styles from "./DevToolbar.module.css";

/** Grouped by what they are for: setting up state, inspecting the page, controlling the server and browser, links. */
const APP_GROUPS: DevApp[][] = [
	[scenariosDevApp, identityDevApp],
	[pageDevApp, requestsDevApp, eventsDevApp, warningsDevApp],
	[serverDevApp, triggersDevApp, linksDevApp],
];

const APPS = APP_GROUPS.flat();

const THEME_CYCLE = [
	{ theme: "auto", label: "Auto", icon: () => <SunMoon /> },
	{ theme: Theme.LIGHT, label: "Light", icon: () => <Sun /> },
	{ theme: Theme.DARK, label: "Dark", icon: () => <Moon /> },
] as const;

/** The site's own dark theme with the hue drained from its surfaces, so the toolbar reads as tooling and not as part of the page. */
const DEV_TOOLS_THEME = Object.fromEntries(
	[0, 1, 2, 3, 4, 5, 6, 7].map((index) => [`--_base-c-${index}`, "0"]),
) as JSX.CSSProperties;

/** Development only toolbar along the bottom of every page, see docs/dev/dev-tools.md. */
export function DevToolbar() {
	const [persisted, setPersisted] = usePersistedState(devToolbarPersisted);
	const [openAppId, setOpenAppId] = createSignal<string | null>(null);
	const openApp = () => APPS.find((app) => app.id === openAppId());

	const setMinimized = (minimized: boolean) => {
		setPersisted({ isMinimized: minimized });
		if (minimized) setOpenAppId(null);
	};

	onSettled(() => {
		for (const app of APPS) app.install?.();
	});

	onSettled(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && openAppId() && !event.defaultPrevented) {
				setOpenAppId(null);
				return;
			}
			if (event.altKey && event.shiftKey && event.code === "KeyD") {
				event.preventDefault();
				setPersisted({ isMinimized: !persisted().isMinimized });
				setOpenAppId(null);
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	});

	return (
		<ThemedRoot>
			<Show
				when={!persisted().isMinimized}
				fallback={
					<button
						type="button"
						class={styles.handle}
						onClick={() => setMinimized(false)}
						aria-label="Show dev tools (Alt+Shift+D)"
						data-tooltip="Dev tools · ⌥⇧D"
					>
						<WandSparkles />
					</button>
				}
			>
				<Show when={openApp()} keyed>
					{(app) => (
						<section
							class={[
								styles.window,
								{ [styles.windowLarge]: app.size === "lg" },
							]}
							aria-label={app.title}
						>
							<header class={styles.windowHeader}>
								<span class={styles.windowIcon}>{app.icon()}</span>
								<div class={styles.windowTitles}>
									<h2 class={styles.windowTitle}>{app.title}</h2>
									<p class={styles.windowDescription}>{app.description}</p>
								</div>
								<SendouButton
									variant="minimal"
									size="small"
									icon={<X />}
									onClick={() => setOpenAppId(null)}
									aria-label="Close (Esc)"
								/>
							</header>
							<div class={styles.windowBody}>
								<app.Component />
							</div>
						</section>
					)}
				</Show>

				<nav class={styles.bar} aria-label="Dev tools">
					<For each={APP_GROUPS}>
						{(group, index) => (
							<>
								{index() > 0 ? (
									<span class={styles.divider} aria-hidden="true" />
								) : null}
								<For each={group}>
									{(app) => (
										<button
											type="button"
											class={styles.appButton}
											aria-pressed={openAppId() === app.id ? "true" : "false"}
											aria-label={app.title}
											data-tooltip={app.title}
											onClick={() =>
												setOpenAppId((current) =>
													current === app.id ? null : app.id,
												)
											}
										>
											{app.icon()}
											{app.badge?.()}
										</button>
									)}
								</For>
							</>
						)}
					</For>
					<span class={styles.divider} aria-hidden="true" />
					<ThemeCycleButton />
					<button
						type="button"
						class={styles.appButton}
						onClick={() => setMinimized(true)}
						aria-label="Hide dev tools (Alt+Shift+D)"
						data-tooltip="Hide · ⌥⇧D"
					>
						<span class={styles.minimizeIcon} aria-hidden="true" />
					</button>
				</nav>
			</Show>
		</ThemedRoot>
	);
}

/** Cycles the site's theme Auto → Light → Dark, saved like the choice in settings. */
function ThemeCycleButton() {
	const { userTheme, setUserTheme } = useTheme();
	const currentIndex = () =>
		Math.max(
			0,
			THEME_CYCLE.findIndex(
				(option) => option.theme === (userTheme() ?? "auto"),
			),
		);
	const current = () => THEME_CYCLE[currentIndex()];
	const next = () => THEME_CYCLE[(currentIndex() + 1) % THEME_CYCLE.length];

	return (
		<button
			type="button"
			class={styles.appButton}
			onClick={() => setUserTheme(next().theme)}
			aria-label={`Theme: ${current().label}, switch to ${next().label}`}
			data-tooltip={`Theme: ${current().label} · click for ${next().label}`}
		>
			{current().icon()}
		</button>
	);
}

/** `data-default-theme` opts out of the viewer's custom theme, the base chroma override then drains the hue. */
function ThemedRoot(props: { children: JSX.Element }) {
	return (
		<div
			class={styles.root}
			data-dev-toolbar="true"
			data-theme="dark"
			data-default-theme="true"
			style={DEV_TOOLS_THEME}
		>
			{props.children}
		</div>
	);
}
