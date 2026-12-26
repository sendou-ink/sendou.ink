/**
 * Signed cookies and cookie-backed sessions, wire-compatible with React Router's `createCookie` /
 * `createCookieSessionStorage` (which they replace) so cookies already in users' browsers keep parsing
 * and cookies set here parse with the old code: the value is base64 of the URI-escaped JSON, signed with
 * HMAC-SHA256 (the first secret signs, every secret is tried when reading), and the `Set-Cookie` string
 * has the same attributes in the same order as React Router's `cookie-es` serializer wrote them.
 * `cookies.server.test.ts` pins this against strings React Router produced.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_MAX_AGE_LIMIT_SECONDS = 34_560_000;
const BROWSER_MAX_COOKIE_LENGTH = 4096;
const COOKIE_NAME_REGEXP = /^[!-:<>-~]+$/;
const COOKIE_VALUE_REGEXP = /^[!-:<-~]*$/;
const DOMAIN_VALUE_REGEXP =
	/^([.]?[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const PATH_VALUE_REGEXP = /^[ -:<-~]*$/;

interface CookieSerializeOptions {
	domain?: string;
	path?: string;
	/** Seconds, capped at 400 days as browsers do. */
	maxAge?: number;
	expires?: Date;
	httpOnly?: boolean;
	secure?: boolean;
	sameSite?: "lax" | "strict" | "none";
}

export interface CookieOptions extends CookieSerializeOptions {
	/** Signing secrets, newest first: the first one signs, all of them are accepted when reading. */
	secrets?: string[];
}

export interface Cookie {
	readonly name: string;
	readonly isSigned: boolean;
	/** The cookie's value from a `Cookie` header: `null` when absent or wrongly signed, `""` when empty. */
	parse(cookieHeader: string | null | undefined): Promise<any>;
	/** A `Set-Cookie` header value; `""` clears the value. */
	serialize(value: unknown, options?: CookieSerializeOptions): Promise<string>;
}

export type SessionData = Record<string, any>;

interface Session<Data = SessionData> {
	/** Always `""`: the whole session lives in the cookie. */
	readonly id: string;
	readonly data: Partial<Data>;
	has(name: keyof Data & string): boolean;
	get<Key extends keyof Data & string>(name: Key): Data[Key] | undefined;
	set<Key extends keyof Data & string>(name: Key, value: Data[Key]): void;
	/** Sets a value that is removed again once read. */
	flash<Key extends keyof Data & string>(name: Key, value: Data[Key]): void;
	unset(name: keyof Data & string): void;
}

export interface SessionStorage<Data = SessionData> {
	getSession(cookieHeader?: string | null): Promise<Session<Data>>;
	commitSession(
		session: Session<Data>,
		options?: CookieSerializeOptions,
	): Promise<string>;
	destroySession(
		session: Session<Data>,
		options?: CookieSerializeOptions,
	): Promise<string>;
}

/** A cookie read and written from the server, signed when `secrets` are given. Defaults to `Path=/` and `SameSite=Lax`. */
export function createCookie(
	name: string,
	cookieOptions: CookieOptions = {},
): Cookie {
	const { secrets = [], ...options } = {
		path: "/",
		sameSite: "lax" as const,
		...cookieOptions,
	};

	return {
		get name() {
			return name;
		},
		get isSigned() {
			return secrets.length > 0;
		},
		async parse(cookieHeader) {
			if (!cookieHeader) return null;

			const cookies = parseCookieHeader(cookieHeader);
			if (!cookies.has(name)) return null;

			const value = cookies.get(name);
			return value ? decodeCookieValue(value, secrets) : "";
		},
		async serialize(value, serializeOptions) {
			return serializeCookie(
				name,
				value === "" ? "" : encodeCookieValue(value, secrets),
				{ ...options, ...serializeOptions },
			);
		},
	};
}

/** Sessions stored whole in a signed cookie (named `__session` unless `cookie.name` says otherwise). */
export function createCookieSessionStorage<Data = SessionData>({
	cookie: cookieOptions,
}: {
	cookie?: CookieOptions & { name?: string };
} = {}): SessionStorage<Data> {
	const cookie = createCookie(
		cookieOptions?.name || "__session",
		cookieOptions,
	);

	return {
		async getSession(cookieHeader) {
			const data = cookieHeader ? await cookie.parse(cookieHeader) : null;

			return createSession<Data>(
				typeof data === "object" && data !== null && !Array.isArray(data)
					? data
					: {},
			);
		},
		async commitSession(session, options) {
			const serialized = await cookie.serialize(session.data, options);
			if (serialized.length > BROWSER_MAX_COOKIE_LENGTH) {
				throw new Error(
					`Cookie length will exceed browser maximum. Length: ${serialized.length}`,
				);
			}

			return serialized;
		},
		async destroySession(_session, options) {
			return cookie.serialize("", {
				...options,
				maxAge: undefined,
				expires: new Date(0),
			});
		},
	};
}

function createSession<Data>(initialData: Record<string, unknown>) {
	const map = new Map<string, unknown>(Object.entries(initialData));
	const flashKey = (name: string) => `__flash_${name}__`;

	const session: Session<Data> = {
		get id() {
			return "";
		},
		get data() {
			return Object.fromEntries(map) as Partial<Data>;
		},
		has(name) {
			return map.has(name) || map.has(flashKey(name));
		},
		get(name) {
			if (map.has(name)) return map.get(name) as Data[typeof name];

			const flashName = flashKey(name);
			if (map.has(flashName)) {
				const value = map.get(flashName);
				map.delete(flashName);
				return value as Data[typeof name];
			}

			return undefined;
		},
		set(name, value) {
			map.set(name, value);
		},
		flash(name, value) {
			map.set(flashKey(name), value);
		},
		unset(name) {
			map.delete(name);
			map.delete(flashKey(name));
		},
	};

	return session;
}

function encodeCookieValue(value: unknown, secrets: string[]) {
	const encoded = encodeData(value);

	return secrets.length > 0 ? sign(encoded, secrets[0]) : encoded;
}

function decodeCookieValue(value: string, secrets: string[]) {
	if (secrets.length === 0) return decodeData(value);

	for (const secret of secrets) {
		const unsigned = unsign(value, secret);
		if (unsigned !== false) return decodeData(unsigned);
	}

	return null;
}

function encodeData(value: unknown) {
	return btoa(myUnescape(encodeURIComponent(JSON.stringify(value))));
}

function decodeData(value: string) {
	try {
		return JSON.parse(decodeURIComponent(myEscape(atob(value))));
	} catch {
		return {};
	}
}

function sign(value: string, secret: string) {
	const hash = createHmac("sha256", secret)
		.update(value)
		.digest("base64")
		.replace(/[=]+$/, "");

	return `${value}.${hash}`;
}

function unsign(cookie: string, secret: string): string | false {
	const index = cookie.lastIndexOf(".");
	const value = cookie.slice(0, index);
	const hash = cookie.slice(index + 1);

	try {
		const signature = Buffer.from(atob(hash), "latin1");
		const expected = createHmac("sha256", secret).update(value).digest();

		return signature.length === expected.length &&
			timingSafeEqual(signature, expected)
			? value
			: false;
	} catch {
		return false;
	}
}

// the legacy `escape()` / `unescape()`, as React Router encodes the value with them
function myEscape(value: string) {
	let result = "";
	for (let index = 0; index < value.length; index++) {
		const char = value.charAt(index);
		if (/[\w*+\-./@]/.test(char)) {
			result += char;
			continue;
		}

		const code = char.charCodeAt(0);
		result +=
			code < 256 ? `%${hex(code, 2)}` : `%u${hex(code, 4).toUpperCase()}`;
	}

	return result;
}

function myUnescape(value: string) {
	let result = "";
	let index = 0;
	while (index < value.length) {
		const char = value.charAt(index++);
		if (char === "%") {
			if (value.charAt(index) === "u") {
				const part = value.slice(index + 1, index + 5);
				if (/^[\da-f]{4}$/i.test(part)) {
					result += String.fromCharCode(Number.parseInt(part, 16));
					index += 5;
					continue;
				}
			} else {
				const part = value.slice(index, index + 2);
				if (/^[\da-f]{2}$/i.test(part)) {
					result += String.fromCharCode(Number.parseInt(part, 16));
					index += 2;
					continue;
				}
			}
		}
		result += char;
	}

	return result;
}

function hex(code: number, length: number) {
	return code.toString(16).padStart(length, "0");
}

/** The cookies of a `Cookie` header: the first of a repeated name wins, values URI-decoded when they can be. */
function parseCookieHeader(header: string) {
	const cookies = new Map<string, string>();
	const length = header.length;
	if (length < 2) return cookies;

	let index = 0;
	do {
		const eqIndex = header.indexOf("=", index);
		if (eqIndex === -1) break;

		const semicolonIndex = header.indexOf(";", index);
		const endIndex = semicolonIndex === -1 ? length : semicolonIndex;
		if (eqIndex > endIndex) {
			index = header.lastIndexOf(";", eqIndex - 1) + 1;
			continue;
		}

		const key = trimmedSlice(header, index, eqIndex);
		if (!cookies.has(key)) {
			cookies.set(
				key,
				decodeValue(trimmedSlice(header, eqIndex + 1, endIndex)),
			);
		}
		index = endIndex + 1;
	} while (index < length);

	return cookies;
}

function trimmedSlice(value: string, min: number, max: number) {
	if (min === max) return "";

	let start = min;
	let end = max;
	while (start < end && isSpaceOrTab(value.charCodeAt(start))) start++;
	while (end > start && isSpaceOrTab(value.charCodeAt(end - 1))) end--;

	return value.slice(start, end);
}

function isSpaceOrTab(code: number) {
	return code === 32 || code === 9;
}

function decodeValue(value: string) {
	if (!value.includes("%")) return value;

	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

function serializeCookie(
	name: string,
	rawValue: string,
	options: CookieSerializeOptions,
) {
	if (!COOKIE_NAME_REGEXP.test(name)) {
		throw new TypeError(`argument name is invalid: ${name}`);
	}
	const value = rawValue ? encodeURIComponent(rawValue) : "";
	if (!COOKIE_VALUE_REGEXP.test(value)) {
		throw new TypeError(`argument val is invalid: ${rawValue}`);
	}
	assertPrefixRules(name, options);

	let result = `${name}=${value}`;
	if (options.maxAge !== undefined) {
		if (!Number.isInteger(options.maxAge)) {
			throw new TypeError(`option maxAge is invalid: ${options.maxAge}`);
		}
		result += `; Max-Age=${Math.max(0, Math.min(options.maxAge, COOKIE_MAX_AGE_LIMIT_SECONDS))}`;
	}
	if (options.domain) {
		if (!DOMAIN_VALUE_REGEXP.test(options.domain)) {
			throw new TypeError(`option domain is invalid: ${options.domain}`);
		}
		result += `; Domain=${options.domain}`;
	}
	if (options.path) {
		if (!PATH_VALUE_REGEXP.test(options.path)) {
			throw new TypeError(`option path is invalid: ${options.path}`);
		}
		result += `; Path=${options.path}`;
	}
	if (options.expires) {
		if (!Number.isFinite(options.expires.valueOf())) {
			throw new TypeError(`option expires is invalid: ${options.expires}`);
		}
		result += `; Expires=${options.expires.toUTCString()}`;
	}
	if (options.httpOnly) result += "; HttpOnly";
	if (options.secure) result += "; Secure";
	if (options.sameSite) {
		result += `; SameSite=${SAME_SITE_ATTRIBUTE[options.sameSite]}`;
	}

	return result;
}

const SAME_SITE_ATTRIBUTE = {
	lax: "Lax",
	strict: "Strict",
	none: "None",
} as const;

function assertPrefixRules(name: string, options: CookieSerializeOptions) {
	const lowerName = name.toLowerCase();
	if (!options.secure) {
		if (options.sameSite === "none") {
			throw new TypeError(
				"SameSite=None cookies must have the Secure attribute",
			);
		}
		if (lowerName.startsWith("__secure-") || lowerName.startsWith("__host-")) {
			throw new TypeError(`${name} cookies must have the Secure attribute`);
		}
	}
	if (lowerName.startsWith("__host-")) {
		if (options.path !== "/") {
			throw new TypeError("__Host- cookies must have Path=/");
		}
		if (options.domain) {
			throw new TypeError("__Host- cookies must not have a Domain attribute");
		}
	}
}
