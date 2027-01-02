/** Makes `Temporal.Now` read `Date.now()`: Vitest's fake timers and `vi.setSystemTime` replace only the latter. */
export function readTemporalNowFromDate() {
	// biome-ignore lint/plugin: what Vitest's fake timers replace
	const instant = () => Temporal.Instant.fromEpochMilliseconds(Date.now());
	const zonedDateTimeISO: typeof Temporal.Now.zonedDateTimeISO = (
		timeZone = Temporal.Now.timeZoneId(),
	) => instant().toZonedDateTimeISO(timeZone);

	Object.assign(Temporal.Now, {
		instant,
		zonedDateTimeISO,
		plainDateTimeISO: (timeZone) =>
			zonedDateTimeISO(timeZone).toPlainDateTime(),
		plainDateISO: (timeZone) => zonedDateTimeISO(timeZone).toPlainDate(),
		plainTimeISO: (timeZone) => zonedDateTimeISO(timeZone).toPlainTime(),
	} satisfies Partial<typeof Temporal.Now>);
}
