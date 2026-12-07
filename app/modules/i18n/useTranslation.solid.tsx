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

const I18nContext = createContext<I18nContextValue>();

/** Provides the i18next instance; in the browser readers of `t` update on language changes and loads. */
export function I18nProvider(props: { instance: i18n; children: JSX.Element }) {
	const [version, setVersion] = createSignal(0);

	onSettled(() => {
		if (isServer) return;

		const bump = () => setVersion((current) => current + 1);
		props.instance.on("languageChanged", bump);
		props.instance.on("loaded", bump);
		props.instance.store.on("added", bump);

		return () => {
			props.instance.off("languageChanged", bump);
			props.instance.off("loaded", bump);
			props.instance.store.off("added", bump);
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

	const t = ((...args: unknown[]) => {
		context.version();
		const getFixedT = context.instance.getFixedT as unknown as (
			this: i18n,
			language: null,
			namespace: Namespace | null,
			keyPrefix?: string,
		) => (...rest: unknown[]) => string;
		const fixed = getFixedT.call(
			context.instance,
			null,
			(namespaces ?? null) as Namespace | null,
			options?.keyPrefix as string | undefined,
		);

		return fixed(...args);
	}) as unknown as TFunction<FallbackNs<N>, TKPrefix>;

	const instance = new Proxy(context.instance, {
		get(target, property) {
			context.version();
			const value = Reflect.get(target, property, target);

			return typeof value === "function" ? value.bind(target) : value;
		},
	});

	return { t, i18n: instance };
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
