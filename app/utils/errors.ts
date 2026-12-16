export class LimitReachedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "LimitReachedError";
	}
}

/** Another request changed what this one was working on first: the user acted on state that is no longer current. */
export class ConcurrentModificationError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "ConcurrentModificationError";
	}
}

export class DuplicateEntryError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DuplicateEntryError";
	}
}
