export function assertUnreachable(x: never): never {
	throw new Error(
		`Didn't expect to get here. Unexpected value: ${JSON.stringify(x)}`,
	);
}

/** @link https://stackoverflow.com/a/69413184 */
export const assertType = <A, _B extends A>() => {};

export type Unpacked<T> = T extends (infer U)[]
	? U
	: T extends (...args: unknown[]) => infer U
		? U
		: T extends Promise<infer U>
			? U
			: T;

export type Nullish<T> = T | null | undefined;

export type Unwrapped<T extends (...args: any) => any> = Unpacked<
	Awaited<ReturnType<T>>
>;

/** What a query taking no arguments resolves to: it is typed `(...args: never[])`, for which `ReturnType` gives `any`. */
export type NoArgsQueryData<T> = T extends (
	...args: never[]
) => Promise<infer TData>
	? TData
	: never;

/**
 * A resource route's answer as its client receives it: passed through JSON (dates as strings, Temporal objects as they are, functions and `undefined` fields dropped).
 */
export type SerializeFrom<T> = T extends (...args: any[]) => unknown
	? SerializedData<DataFrom<T>>
	: T;

type DataFrom<T> = 0 extends 1 & T
	? undefined
	: T extends (...args: any[]) => unknown
		? VoidToUndefined<Awaited<ReturnType<T>>>
		: undefined;

type VoidToUndefined<T> = IsVoid<T> extends true ? undefined : T;

type IsVoid<T> =
	(<U>() => U extends T ? 1 : 2) extends <U>() => U extends void ? 1 : 2
		? true
		: false;

type SerializedData<T> = T extends Response ? never : Serialize<T>;

type TemporalObject = InstanceType<
	(typeof Temporal)[Exclude<keyof typeof Temporal, "Now">]
>;

type Serialize<T> = T extends
	| string
	| number
	| boolean
	| null
	| undefined
	| TemporalObject
	? T
	: T extends Date | URL
		? string
		: T extends ((...args: any[]) => unknown) | symbol
			? undefined
			: T extends Promise<unknown> | bigint
				? never
				: T extends
							| ReadonlyMap<unknown, unknown>
							| ReadonlySet<unknown>
							| RegExp
							| Error
					? Record<string, never>
					: T extends []
						? []
						: T extends readonly [infer F, ...infer R]
							? [Serialize<F>, ...Serialize<R>]
							: T extends Array<infer U>
								? Array<Serialize<U>>
								: T extends readonly unknown[]
									? readonly Serialize<T[number]>[]
									: T extends Record<any, any>
										? { [K in keyof T]: Serialize<T[K]> }
										: undefined;
