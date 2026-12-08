// twin-of: hooks.ts@1a7c7a5f4b3b
import { useLocation, useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import { type Accessor, createMemo, onSettled } from "solid-js";
import { IS_DEV_BUILD } from "~/utils/dev-build";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "./search-params";
import * as SearchParams from "./search-params";

type AnyShape = Record<string, ParamDef<any>>;

interface SetSearchParamsOptions {
	replace?: boolean;
	preventScrollReset?: boolean;
	/** Unused in the Solid build: a write only refetches the loaders whose params it changes. */
	loader?: boolean;
}

type SetSearchParams<Shape extends AnyShape> = (
	updates: Partial<SearchParamsValues<Shape>>,
	opts?: SetSearchParamsOptions,
) => void;

/** Kept for parity with the React build, where it pins the hydration search. The router's location covers it here. */
export function SearchParamsProvider(props: { children: JSX.Element }) {
	return props.children;
}

/**
 * Writes are merges (unmentioned params preserved, `resets` applied, defaults removed), done as one
 * navigation that refetches only the loaders reading a changed param.
 */
export function useSearchParamsTyped<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): [Accessor<SearchParamsValues<Shape>>, SetSearchParams<Shape>] {
	const values = useDecodedValues(definition, definition.keys);
	const setParams = useSetSearchParams(definition);

	return [values, setParams];
}

/** One param's value, updating only when its raw string value changes. */
export function useSearchParam<
	Shape extends AnyShape,
	K extends keyof Shape & string,
>(
	definition: SearchParamsDefinition<Shape>,
	key: K,
): [
	Accessor<SearchParamsValues<Shape>[K]>,
	(value: SearchParamsValues<Shape>[K], opts?: SetSearchParamsOptions) => void,
] {
	const values = useDecodedValues(definition, [key]);
	const setParams = useSetSearchParams(definition);

	const setValue = (
		value: SearchParamsValues<Shape>[K],
		opts?: SetSearchParamsOptions,
	) => {
		setParams({ [key]: value } as Partial<SearchParamsValues<Shape>>, opts);
	};

	return [() => values()[key], setValue];
}

function useDecodedValues<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
	keys: string[],
): Accessor<SearchParamsValues<Shape>> {
	const location = useLocation();
	const relevantSearch = createMemo(() =>
		SearchParams.pickRelevantSearch(keys, location.search),
	);

	onSettled(() => {
		if (!IS_DEV_BUILD) return;

		return SearchParams.trackReaderForDevTools(definition);
	});

	return createMemo(
		() => definition.parse(new URLSearchParams(relevantSearch())),
		{ equals: isDeepEqual },
	);
}

function useSetSearchParams<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): SetSearchParams<Shape> {
	const navigate = useNavigate();

	return (updates, opts) => {
		const current = new URLSearchParams(window.location.search);
		const { next } = SearchParams.applyToSearchParams(
			definition,
			current,
			updates,
		);

		const queryString = next.toString();
		if (queryString === current.toString()) return;

		navigate(
			`${window.location.pathname}${queryString ? `?${queryString}` : ""}${window.location.hash}`,
			{
				replace: opts?.replace ?? true,
				scroll: !(opts?.preventScrollReset ?? true),
			},
		);
	};
}
