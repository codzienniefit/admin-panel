import { describe, expect, it } from "vitest";
import { blankChallenge, type Challenge } from "@/data/schemas/challenge";
import { applyValues, fromChallenge } from "./ChallengeContentForm";

// What the challenge form writes onto the stored challenge. Only what was
// changed in the form since it was filled: the challenge may have been saved
// by someone else meanwhile, and an untouched field must keep what is stored.

const stored = (overrides: Partial<Challenge> = {}): Challenge => ({
	...(blankChallenge("2026-11-01T10:00:00.000Z") as Challenge),
	id: "C7",
	etag: 'W/"1"',
	title: "Wiosna",
	subtitle: "Cztery tygodnie",
	lengthDays: 28,
	...overrides,
});

describe("applyValues", () => {
	it("writes the status only when it was changed in the form", () => {
		const challenge = stored({ status: "published" });
		const opened = fromChallenge(challenge);

		// someone hid it meanwhile; an edit of the title keeps that
		const hidden = structuredClone({ ...challenge, status: "hidden" as const });
		applyValues(hidden, { ...opened, title: "Wiosna 2027" }, opened);
		expect(hidden.status).toBe("hidden");

		const draft = structuredClone(challenge);
		applyValues(draft, { ...opened, status: "hidden" }, opened);
		expect(draft.status).toBe("hidden");
	});

	it("writes nothing when nothing was changed in the form", () => {
		const challenge = stored({ subtitle: " z odstępem " });
		const draft = structuredClone(challenge);
		applyValues(draft, fromChallenge(challenge), fromChallenge(challenge));
		expect(draft).toEqual(challenge);
	});

	it("keeps the access ids of a free challenge that carries them (a bundle)", () => {
		const bundle = stored({
			pro: false,
			unlockedByEntitlementIds: ["pakiet_wiosna"],
			discountedForEntitlementIds: ["pro"],
			offeringId: "oferta",
		});
		const draft = structuredClone(bundle);
		const opened = fromChallenge(bundle);

		applyValues(draft, { ...opened, title: "Wiosna 2027" }, opened);

		expect(draft.title).toBe("Wiosna 2027");
		expect(draft.unlockedByEntitlementIds).toEqual(["pakiet_wiosna"]);
		expect(draft.discountedForEntitlementIds).toEqual(["pro"]);
		expect(draft.offeringId).toBe("oferta");
	});

	it("clears the access ids when the challenge is switched to free in the form", () => {
		const paid = stored({
			pro: true,
			unlockedByEntitlementIds: ["pro"],
			offeringId: "oferta",
		});
		const draft = structuredClone(paid);
		const opened = fromChallenge(paid);

		applyValues(draft, { ...opened, pro: false }, opened);

		expect(draft.pro).toBe(false);
		expect(draft.unlockedByEntitlementIds).toEqual([]);
		expect(draft.offeringId).toBeNull();
	});

	it("does not undo a change someone else saved while the form was open", () => {
		const opened = fromChallenge(stored());
		// saved meanwhile by someone else
		const now = stored({ subtitle: "Pięć tygodni", lengthDays: 35 });
		const draft = structuredClone(now);

		applyValues(draft, { ...opened, title: "Wiosna 2027" }, opened);

		expect(draft.title).toBe("Wiosna 2027");
		expect(draft.subtitle).toBe("Pięć tygodni");
		expect(draft.lengthDays).toBe(35);
	});
});
