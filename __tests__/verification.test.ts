import {
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  MAX_REQUESTS_PER_DEVICE_PER_HOUR,
  MAX_REQUESTS_PER_EMAIL_PER_HOUR,
  RESEND_COOLDOWN_SECONDS,
  createVerificationService,
  formatResendCountdown,
  generateVerificationCode,
  hashCode,
  validateVerificationEmail,
  type VerificationState,
  type VerificationStore,
} from "@/lib/verificationRules";

function memoryStore(): VerificationStore & { state: VerificationState } {
  const store = {
    state: { codes: [], events: [], verified: [] } as VerificationState,
    async load() {
      return JSON.parse(JSON.stringify(store.state)) as VerificationState;
    },
    async save(next: VerificationState) {
      store.state = JSON.parse(JSON.stringify(next)) as VerificationState;
    },
  };
  return store;
}

/** Deterministic code generator: 000000, 000001, … */
function sequenceCodes() {
  let n = 0;
  return () => String(n++).padStart(6, "0");
}

function setup() {
  const store = memoryStore();
  let now = 1_700_000_000_000;
  const service = createVerificationService({
    store,
    now: () => now,
    generateCode: sequenceCodes(),
  });
  return {
    store,
    service,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("validateVerificationEmail", () => {
  it("accepts a campus address regardless of case and whitespace", () => {
    expect(validateVerificationEmail("  Student@ULAB.edu.bd ")).toEqual({
      ok: true,
      email: "student@ulab.edu.bd",
    });
  });

  it("rejects other domains with the domain error", () => {
    for (const email of [
      "student@gmail.com",
      "student@ulab.edu.bd.evil.com",
      "student@notulab.edu.bd",
      "student@sub.ulab.edu.bd",
      "student@ulab.edu.bd ",
    ]) {
      const result = validateVerificationEmail(email);
      if (email === "student@ulab.edu.bd ") {
        // Trailing whitespace is normalised away.
        expect(result.ok).toBe(true);
      } else {
        expect(result).toEqual({ ok: false, error: "invalid_domain" });
      }
    }
  });

  it("rejects malformed addresses", () => {
    expect(validateVerificationEmail("")).toEqual({ ok: false, error: "invalid_email" });
    expect(validateVerificationEmail("student@")).toEqual({ ok: false, error: "invalid_email" });
  });
});

describe("code storage", () => {
  it("stores only a salted hash, never the plaintext", async () => {
    const { service, store } = setup();
    const result = await service.request("student@ulab.edu.bd", "device-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.demoCode).toBe("000000");

    const record = store.state.codes[0];
    expect(record).toBeDefined();
    expect(Object.keys(record).sort()).toEqual(["attempts", "codeHash", "createdAt", "email", "expiresAt", "salt"]);
    expect(record.codeHash).toBe(hashCode("000000", record.salt));
    expect(record.codeHash).not.toBe("000000");
    expect(record.salt).not.toBe("000000");
  });

  it("never returns the code when confirmation fails", async () => {
    const { service } = setup();
    await service.request("student@ulab.edu.bd", "device-1");
    const result = await service.confirm("student@ulab.edu.bd", "999999");
    expect(result).toEqual({ ok: false, error: "incorrect" });
  });
});

describe("confirmation", () => {
  it("accepts the correct code once", async () => {
    const { service } = setup();
    await service.request("student@ulab.edu.bd", "device-1");

    expect(await service.confirm("student@ulab.edu.bd", "000000")).toEqual({ ok: true });
    expect(await service.isVerified("student@ulab.edu.bd")).toBe(true);
    // A replayed code is no longer valid.
    expect(await service.confirm("student@ulab.edu.bd", "000000")).toEqual({ ok: false, error: "no_code" });
  });

  it("expires the code after 10 minutes", async () => {
    const { service, advance } = setup();
    await service.request("student@ulab.edu.bd", "device-1");
    advance(CODE_TTL_MS);
    expect(await service.confirm("student@ulab.edu.bd", "000000")).toEqual({ ok: false, error: "expired" });
    expect(await service.isVerified("student@ulab.edu.bd")).toBe(false);
  });

  it("invalidates the code after 5 wrong attempts", async () => {
    const { service } = setup();
    await service.request("student@ulab.edu.bd", "device-1");

    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      expect(await service.confirm("student@ulab.edu.bd", "999999")).toEqual({ ok: false, error: "incorrect" });
    }
    expect(await service.confirm("student@ulab.edu.bd", "999999")).toEqual({
      ok: false,
      error: "too_many_attempts",
    });

    // The burned code cannot be resurrected.
    expect(await service.confirm("student@ulab.edu.bd", "000000")).toEqual({ ok: false, error: "no_code" });
    expect(await service.isVerified("student@ulab.edu.bd")).toBe(false);
  });

  it("rejects a code from a different address", async () => {
    const { service } = setup();
    await service.request("one@ulab.edu.bd", "device-1");
    expect(await service.confirm("two@ulab.edu.bd", "000000")).toEqual({ ok: false, error: "no_code" });
  });
});

describe("resending", () => {
  it("blocks resends for 60 seconds and reports a countdown", async () => {
    const { service, advance } = setup();
    const first = await service.request("student@ulab.edu.bd", "device-1");
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.retryAfterSeconds).toBe(RESEND_COOLDOWN_SECONDS);

    advance(15_000);
    const early = await service.request("student@ulab.edu.bd", "device-1");
    expect(early.ok).toBe(false);
    if (!early.ok) {
      expect(early.error).toBe("rate_limited");
      expect(early.retryAfterSeconds).toBe(RESEND_COOLDOWN_SECONDS - 15);
    }

    advance(RESEND_COOLDOWN_SECONDS * 1000);
    expect((await service.request("student@ulab.edu.bd", "device-1")).ok).toBe(true);
  });

  it("invalidates the earlier code when a new one is requested", async () => {
    const { service, advance } = setup();
    await service.request("student@ulab.edu.bd", "device-1");
    advance(RESEND_COOLDOWN_SECONDS * 1000);
    await service.request("student@ulab.edu.bd", "device-1");

    expect(await service.confirm("student@ulab.edu.bd", "000000")).toEqual({ ok: false, error: "incorrect" });
    expect(await service.confirm("student@ulab.edu.bd", "000001")).toEqual({ ok: true });
  });

  it("allows at most 3 codes per email per hour", async () => {
    const { service, advance } = setup();
    for (let i = 0; i < MAX_REQUESTS_PER_EMAIL_PER_HOUR; i++) {
      expect((await service.request("student@ulab.edu.bd", `device-${i}`)).ok).toBe(true);
      advance(RESEND_COOLDOWN_SECONDS * 1000);
    }
    const blocked = await service.request("student@ulab.edu.bd", "device-x");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toBe("rate_limited");
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it("allows at most 6 codes per device per hour", async () => {
    const { service, advance } = setup();
    for (let i = 0; i < MAX_REQUESTS_PER_DEVICE_PER_HOUR; i++) {
      expect((await service.request(`student${i}@ulab.edu.bd`, "shared-device")).ok).toBe(true);
      advance(RESEND_COOLDOWN_SECONDS * 1000);
    }
    const blocked = await service.request("another@ulab.edu.bd", "shared-device");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toBe("rate_limited");
  });
});

describe("helpers", () => {
  it("formats the resend countdown as m:ss", () => {
    expect(formatResendCountdown(60)).toBe("1:00");
    expect(formatResendCountdown(45)).toBe("0:45");
    expect(formatResendCountdown(5)).toBe("0:05");
    expect(formatResendCountdown(-3)).toBe("0:00");
  });

  it("generates a 6-digit code", () => {
    for (let i = 0; i < 50; i++) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
  });
});
