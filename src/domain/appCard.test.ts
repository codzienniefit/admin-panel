import { describe, expect, it } from "vitest";
import { appCardTab, appLevelLine, appMinutes } from "./appCard";

describe("the app's workout card", () => {
	it("writes the level the way the backend does", () => {
		expect(appLevelLine("all")).toBe("Różne poziomy");
		expect(appLevelLine("beginner")).toBe("Dla początkujących");
		expect(appLevelLine("pregnancy")).toBe("Dla osób w ciąży");
		expect(appLevelLine("nowy")).toBe("");
		expect(appLevelLine(null)).toBe("");
	});

	it("rounds the minutes and has no circle without a length", () => {
		expect(appMinutes(30)).toBe("30");
		expect(appMinutes(0)).toBeNull();
	});

	it("shows LIVE, or PREMIERA only before the premiere", () => {
		const now = new Date("2026-12-07T12:00:00Z");
		expect(appCardTab({ liveAtUtc: "2026-12-01T17:00:00Z" }, now)).toBe("LIVE");
		expect(appCardTab({ availableAtUtc: "2026-12-10T04:00:00Z" }, now)).toBe(
			"PREMIERA",
		);
		expect(
			appCardTab({ availableAtUtc: "2026-12-01T04:00:00Z" }, now),
		).toBeNull();
		expect(appCardTab({}, now)).toBeNull();
	});
});

describe("links into the app", () => {
	it("opens a workout, a challenge or a plan on its own screen", async () => {
		const { workoutDeepLink, challengeDeepLink } = await import("./appCard");
		expect(workoutDeepLink("W293")).toBe("codzienniefit://workout/W293");
		expect(
			challengeDeepLink({ id: "C71", liveAtUtc: "2026-11-09T12:00:00Z" }),
		).toBe("codzienniefit://challenge/C71");
		expect(challengeDeepLink({ id: "C64", liveAtUtc: null })).toBe(
			"codzienniefit://plan/C64",
		);
	});
});
