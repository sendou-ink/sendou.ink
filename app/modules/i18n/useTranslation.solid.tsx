/**
 * Translations in Solid components, the replacement of `react-i18next`. On the server {@link useTranslation}
 * translates with the request's i18next instance; in the browser there is no i18next: the build compiles
 * `t` calls into the page's texts (`vite-i18n-plugin.ts`) and the `t` returned here only serves the keys
 * known at runtime (see `compiled.solid.ts`). Changing the language reloads the page.
 */
import { getRequestEvent, isServer, type JSX } from "@solidjs/web";
import type {
	DefaultNamespace,
	FlatNamespace,
	i18n,
	KeyPrefix,
	Namespace,
	TFunction,
} from "i18next";
import { For } from "solid-js";
import * as Compiled from "./compiled.solid";

type FallbackNs<N> = N extends undefined ? DefaultNamespace : N;

type FixedT = (...args: unknown[]) => unknown;

/** What components read of the i18next instance, the same in the browser and on the server. */
interface I18nInstance {
	language: string;
	dir: () => "ltr" | "rtl";
	exists: (key: string) => boolean;
	hasLoadedNamespace: (namespace: string) => boolean;
}

/** Option-less translations per i18next instance and namespace scope, the same strings are asked for across components and requests. */
const serverScopes = new WeakMap<i18n, Map<string, Map<string, string>>>();

const browserInstance: I18nInstance = {
	get language() {
		return Compiled.languages()[0];
	},
	dir: () => "ltr",
	exists: (key) => Compiled.exists(key),
	hasLoadedNamespace: () => true,
};

/**
 * `t` for the given namespaces (the first is the default, others are reached with `ns:key`) and the
 * i18next instance.
 */
export function useTranslation<
	const N extends
		| FlatNamespace
		| readonly [FlatNamespace, ...FlatNamespace[]]
		| undefined = undefined,
	TKPrefix extends KeyPrefix<FallbackNs<N>> = undefined,
>(namespaces?: N, options?: { keyPrefix?: TKPrefix }) {
	const keyPrefix = options?.keyPrefix as string | undefined;

	if (isServer) {
		const instance = getRequestEvent()?.locals.i18n;
		if (!instance) throw new Error("No i18next instance for the request");

		return {
			t: serverT(instance, namespaces, keyPrefix) as unknown as TFunction<
				FallbackNs<N>,
				TKPrefix
			>,
			i18n: instance as unknown as I18nInstance,
		};
	}

	const namespaceList =
		namespaces === undefined
			? undefined
			: typeof namespaces === "string"
				? [namespaces]
				: (namespaces as readonly string[]);
	const t = (key: string, translationOptions?: Record<string, unknown>) =>
		Compiled.t(
			keyPrefix ? `${keyPrefix}.${key}` : key,
			translationOptions,
			namespaceList,
		);

	return {
		t: t as unknown as TFunction<FallbackNs<N>, TKPrefix>,
		i18n: browserInstance,
	};
}

/**
 * `<Trans>` of react-i18next for the cases the app uses: a translation whose `<0>…</0>`-style tags (an array of
 * components) or `<name>…</name>`-style tags (a record) are replaced with the given components, each rendering the
 * tag's inner text as its children.
 */
export function Trans(props: {
	t: (key: string, options?: Record<string, unknown>) => string;
	i18nKey: string;
	values?: Record<string, unknown>;
	components?:
		| Array<(children: string) => JSX.Element>
		| Record<string, (children: string) => JSX.Element>;
}) {
	const parts = () => splitTags(props.t(props.i18nKey, props.values ?? {}));

	return (
		<For each={parts()}>
			{(part) =>
				typeof part === "string"
					? part
					: ((
							props.components as
								| Record<string, (children: string) => JSX.Element>
								| undefined
						)?.[part.tag]?.(part.text) ?? part.text)
			}
		</For>
	);
}

function serverT(
	instance: i18n,
	namespaces: FlatNamespace | readonly FlatNamespace[] | undefined,
	keyPrefix: string | undefined,
) {
	const namespaceKey =
		typeof namespaces === "string" ? namespaces : (namespaces?.join(",") ?? "");
	const scopeKey = keyPrefix
		? `${namespaceKey}\u0000${keyPrefix}`
		: namespaceKey;
	const getFixedT = instance.getFixedT as unknown as (
		this: i18n,
		language: null,
		namespace: Namespace | null,
		keyPrefix?: string,
	) => FixedT;
	const fixed = getFixedT.call(
		instance,
		null,
		(namespaces ?? null) as Namespace | null,
		keyPrefix,
	);
	let cache: Map<string, string> | undefined;

	return (...args: unknown[]) => {
		const [key] = args;
		if (args.length !== 1 || typeof key !== "string") return fixed(...args);

		cache ??= serverScope(instance, scopeKey);
		const cached = cache.get(key);
		if (cached !== undefined) return cached;

		const translated = fixed(key);
		if (typeof translated === "string") cache.set(key, translated);

		return translated;
	};
}

function serverScope(instance: i18n, scopeKey: string) {
	let scopes = serverScopes.get(instance);
	if (!scopes) {
		scopes = new Map();
		serverScopes.set(instance, scopes);
	}
	let scope = scopes.get(scopeKey);
	if (!scope) {
		scope = new Map();
		scopes.set(scopeKey, scope);
	}

	return scope;
}

function splitTags(text: string) {
	const result: Array<string | { tag: string; text: string }> = [];
	const tagRegex = /<(\w+)>(.*?)<\/\1>/g;
	let lastIndex = 0;
	for (const match of text.matchAll(tagRegex)) {
		if (match.index > lastIndex)
			result.push(text.slice(lastIndex, match.index));
		result.push({ tag: match[1], text: match[2] });
		lastIndex = match.index + match[0].length;
	}
	if (lastIndex < text.length) result.push(text.slice(lastIndex));

	return result;
}
