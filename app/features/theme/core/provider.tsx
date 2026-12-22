import { isServer, type JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	onFlush,
	onSettled,
	useContext,
} from "solid-js";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMutation } from "~/hooks/useMutation";
import * as mutations from "../api/theme-mutations";

const Theme = {
	DARK: "dark",
	LIGHT: "light",
} as const;
type Theme = (typeof Theme)[keyof typeof Theme];
const themes = Object.values(Theme);

/** Values are accessors, `setUserTheme` a plain function. */
type ThemeContextType = {
	htmlThemeClass: Accessor<Theme | "">;
	metaColorScheme: Accessor<"light dark" | "dark light">;
	userTheme: Accessor<Theme | "auto" | null>;
	setUserTheme: (newTheme: Theme | "auto") => void;
};

const ThemeContext = createContext<ThemeContextType>();

const PREFERS_LIGHT_MQ = "(prefers-color-scheme: light)";

function getSystemTheme() {
	return window.matchMedia(PREFERS_LIGHT_MQ).matches ? Theme.LIGHT : Theme.DARK;
}

// the client hydrates with the real theme already: `CLIENT_THEME_SCRIPT` put it on <html>
// before hydration, so it matches the DOM
function useSystemTheme(): Accessor<Theme | null> {
	const [systemTheme, setSystemTheme] = createSignal<Theme | null>(
		isServer ? null : getSystemTheme(),
	);

	onSettled(() => {
		const mediaQuery = window.matchMedia(PREFERS_LIGHT_MQ);
		const onChange = () => setSystemTheme(getSystemTheme());
		onChange();
		mediaQuery.addEventListener("change", onChange);

		return () => mediaQuery.removeEventListener("change", onChange);
	});

	return systemTheme;
}

type ThemeProviderProps = {
	children: JSX.Element;
	specifiedTheme: Theme | null;
	themeSource: "user-preference" | "static";
};

function colorScheme(theme: Theme | "") {
	return theme === Theme.LIGHT ? "light dark" : "dark light";
}

function ThemeProvider(props: ThemeProviderProps) {
	const isStatic = () => props.themeSource === "static";
	const [userPreference, setUserPreference] = createSeededSignal<
		Theme | "auto"
	>(() =>
		isStatic()
			? (props.specifiedTheme ?? Theme.DARK)
			: (props.specifiedTheme ?? "auto"),
	);

	const systemTheme = useSystemTheme();
	const persistTheme = useMutation(mutations.setTheme);

	const resolvedTheme = (): Theme | "" =>
		isStatic()
			? (props.specifiedTheme ?? Theme.DARK)
			: userPreference() === "auto"
				? (systemTheme() ?? "")
				: (userPreference() as Theme);

	const handleSetUserTheme = (newTheme: Theme | "auto") => {
		// switches now, not once the cookie is set
		onFlush(() => setUserPreference(newTheme));
		void persistTheme(newTheme);
	};

	return (
		<ThemeContext
			value={{
				htmlThemeClass: resolvedTheme,
				metaColorScheme: () => colorScheme(resolvedTheme()),
				userTheme: () => (isStatic() ? null : userPreference()),
				setUserTheme: handleSetUserTheme,
			}}
		>
			{props.children}
		</ThemeContext>
	);
}

const CLIENT_THEME_SCRIPT = `
;(() => {
  const theme = window.matchMedia(${JSON.stringify(PREFERS_LIGHT_MQ)}).matches
    ? 'light'
    : 'dark';
  const cl = document.documentElement.classList;
  const themeAlreadyApplied = cl.contains('light') || cl.contains('dark');
  if (!themeAlreadyApplied) {
    cl.add(theme);
  }
  const meta = document.querySelector('meta[name=color-scheme]');
  if (meta) {
    meta.content = theme === 'dark' ? 'dark light' : 'light dark';
  }
})();
`;

function ThemeHead() {
	const { userTheme, metaColorScheme } = useTheme();
	// the first value only, later changes keep (or keep out) the script
	const initialUserTheme = createMemo<{ value: Theme | "auto" | null }>(
		(previous) => previous ?? { value: userTheme() },
	);

	return (
		<>
			<meta name="color-scheme" content={metaColorScheme()} />
			{initialUserTheme().value === "auto" ? (
				<script innerHTML={CLIENT_THEME_SCRIPT} />
			) : null}
		</>
	);
}

/** The theme context: `htmlThemeClass`, `metaColorScheme` and `userTheme` are accessors. */
function useTheme() {
	return useContext(ThemeContext);
}

function isTheme(value: unknown): value is Theme {
	return typeof value === "string" && themes.includes(value as Theme);
}

export { isTheme, Theme, ThemeHead, ThemeProvider, useTheme };
