/**
 * Translations in Solid components, the replacement of `react-i18next`: {@link useTranslation} returns a
 * `t` that re-renders its readers when the language changes or namespaces load. The i18next instance
 * comes from {@link I18nProvider}: the request's instance on the server, the global one in the browser.
 */
import { isServer, type JSX } from "@solidjs/web";
import type {
	DefaultNamespace,
	FlatNamespace,
	i18n,
	KeyPrefix,
	Namespace,
	TFunction,
} from "i18next";
import {
	type Accessor,
	createContext,
	createSignal,
	For,
	onSettled,
	useContext,
} from "solid-js";

type FallbackNs<N> = N extends undefined ? DefaultNamespace : N;

interface I18nContextValue {
	instance: i18n;
	version: Accessor<number>;
}

type FixedT = (...args: unknown[]) => unknown;

const I18nContext = createContext<I18nContextValue>();

interface TranslationState {
	/** Option-less translations per namespace scope, the same strings are asked for across components and (server) requests. */
	scopes: Map<string, Map<string, string>>;
	/** Namespaces read before they loaded: their arrival is the only load that changes a rendered text. */
	awaitedNamespaces: Set<string>;
}

const translationStates = new WeakMap<i18n, TranslationState>();

/** Provides the i18next instance; in the browser readers of `t` update on language changes and on loads of namespaces they read too early. */
export function I18nProvider(props: { instance: i18n; children: JSX.Element }) {
	const [version, setVersion] = createSignal(0);

	onSettled(() => {
		if (isServer) return;

		const state = translationState(props.instance);
		const bump = () => setVersion((current) => current + 1);
		const bumpIfAwaited = (_language: string, namespace: string) => {
			if (state.awaitedNamespaces.delete(namespace)) bump();
		};
		props.instance.on("languageChanged", bump);
		props.instance.store.on("added", bumpIfAwaited);

		return () => {
			props.instance.off("languageChanged", bump);
			props.instance.store.off("added", bumpIfAwaited);
		};
	});

	return (
		<I18nContext value={{ instance: props.instance, version }}>
			{props.children}
		</I18nContext>
	);
}

/**
 * `t` for the given namespaces (the first is the default, others are reached with `ns:key`) and the
 * i18next instance. Call `t` in JSX, memos or effects so the text follows the language.
 */
export function useTranslation<
	const N extends
		| FlatNamespace
		| readonly [FlatNamespace, ...FlatNamespace[]]
		| undefined = undefined,
	TKPrefix extends KeyPrefix<FallbackNs<N>> = undefined,
>(namespaces?: N, options?: { keyPrefix?: TKPrefix }) {
	const context = useContext(I18nContext);

	const keyPrefix = options?.keyPrefix as string | undefined;
	const namespaceKey =
		typeof namespaces === "string" ? namespaces : (namespaces?.join(",") ?? "");
	const scopeKey = keyPrefix
		? `${namespaceKey}\u0000${keyPrefix}`
		: namespaceKey;
	let cache: Map<string, string> | undefined;
	let fixed: FixedT | undefined;
	let fixedVersion = -1;
	const fixedT = (version: number) => {
		if (!fixed || version !== fixedVersion) {
			const getFixedT = context.instance.getFixedT as unknown as (
				this: i18n,
				language: null,
				namespace: Namespace | null,
				keyPrefix?: string,
			) => FixedT;
			fixed = getFixedT.call(
				context.instance,
				null,
				(namespaces ?? null) as Namespace | null,
				keyPrefix,
			);
			fixedVersion = version;
		}

		return fixed;
	};

	const isLoaded = (key: unknown) => {
		const firstKey = Array.isArray(key) ? key[0] : key;
		if (isServer || typeof firstKey !== "string") return true;

		const separatorIndex = firstKey.indexOf(":");
		const namespace =
			separatorIndex > 0
				? firstKey.slice(0, separatorIndex)
				: ([namespaces ?? []].flat()[0] ??
					[context.instance.options.defaultNS ?? []].flat()[0]);
		if (
			!namespace ||
			context.instance.hasResourceBundle(context.instance.language, namespace)
		) {
			return true;
		}

		translationState(context.instance).awaitedNamespaces.add(namespace);
		return false;
	};

	const t = ((...args: unknown[]) => {
		const version = context.version();
		const [key] = args;
		if (args.length !== 1 || typeof key !== "string") {
			isLoaded(key);
			return fixedT(version)(...args);
		}

		cache ??= scopedTranslationCache(context.instance, scopeKey);
		const cached = cache.get(key);
		if (cached !== undefined) return cached;

		const translated = fixedT(version)(key);
		if (typeof translated === "string" && isLoaded(key)) {
			cache.set(key, translated);
		}

		return translated;
	}) as unknown as TFunction<FallbackNs<N>, TKPrefix>;

	let instance: i18n | undefined;

	return {
		t,
		get i18n() {
			instance ??= new Proxy(context.instance, {
				get(target, property) {
					context.version();
					const value = Reflect.get(target, property, target);

					return typeof value === "function" ? value.bind(target) : value;
				},
			});

			return instance;
		},
	};
}

/**
 * `<Trans>` of react-i18next for the cases the app uses: a translation whose `<0>…</0>`-style tags are
 * replaced with the given components (each rendering the tag's inner text as its children).
 */
export function Trans(props: {
	t: (key: string, options?: Record<string, unknown>) => string;
	i18nKey: string;
	values?: Record<string, unknown>;
	components?: Array<(children: string) => JSX.Element>;
}) {
	const parts = () => splitTags(props.t(props.i18nKey, props.values ?? {}));

	return (
		<For each={parts()}>
			{(part) =>
				typeof part === "string"
					? part
					: (props.components?.[part.index]?.(part.text) ?? part.text)
			}
		</For>
	);
}

function splitTags(text: string) {
	const result: Array<string | { index: number; text: string }> = [];
	const tagRegex = /<(\d+)>(.*?)<\/\1>/g;
	let lastIndex = 0;
	for (const match of text.matchAll(tagRegex)) {
		if (match.index > lastIndex)
			result.push(text.slice(lastIndex, match.index));
		result.push({ index: Number(match[1]), text: match[2] });
		lastIndex = match.index + match[0].length;
	}
	if (lastIndex < text.length) result.push(text.slice(lastIndex));

	return result;
}

function translationState(instance: i18n) {
	let state = translationStates.get(instance);
	if (!state) {
		const created: TranslationState = {
			scopes: new Map(),
			awaitedNamespaces: new Set(),
		};
		// a game language switch reloads namespaces and then emits languageChanged
		instance.on("languageChanged", () => {
			for (const scope of created.scopes.values()) scope.clear();
		});
		translationStates.set(instance, created);
		state = created;
	}

	return state;
}

function scopedTranslationCache(instance: i18n, scopeKey: string) {
	const { scopes } = translationState(instance);
	let scope = scopes.get(scopeKey);
	if (!scope) {
		scope = new Map();
		scopes.set(scopeKey, scope);
	}

	return scope;
}
