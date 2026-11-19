import { EMAIL_RE, checkEmailDomain, normalizeEmail } from "@/lib/email";

type Answer = { type: number; data?: string };
const dns = (status: number, answer: Answer[] = []) => ({ Status: status, Answer: answer });

function mockDns(map: Record<string, ReturnType<typeof dns> | "error">) {
  return jest.spyOn(globalThis, "fetch").mockImplementation((input: RequestInfo) => {
    const url = String(input);
    const domain = decodeURIComponent(url.match(/name=([^&]+)/)?.[1] ?? "");
    const type = url.match(/type=(\w+)/)?.[1];
    const answer = map[`${domain}/${type}`];
    if (!answer || answer === "error") return Promise.reject(new Error("offline"));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) } as Response);
  });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("email format", () => {
  it("accepts normal addresses", () => {
    expect(EMAIL_RE.test("Rafi@ULAB.edu.bd")).toBe(true);
    expect(EMAIL_RE.test("a.b+tag@example.co")).toBe(true);
  });
  it("rejects missing or malformed parts", () => {
    expect(EMAIL_RE.test("rafi@gmail")).toBe(false);
    expect(EMAIL_RE.test("rafi ulab.edu.bd")).toBe(false);
    expect(EMAIL_RE.test("@ulab.edu.bd")).toBe(false);
  });
  it("normalizes case and whitespace", () => {
    expect(normalizeEmail("  Rafi@Ulab.EDU.bd ")).toBe("rafi@ulab.edu.bd");
  });
});

describe("domain mail check", () => {
  it("passes a domain with MX records", async () => {
    mockDns({ "ulab.edu.bd/MX": dns(0, [{ type: 15, data: "aspmx.l.google.com." }]) });
    await expect(checkEmailDomain("rafi@ulab.edu.bd")).resolves.toBe("ok");
  });

  it("flags a domain that does not exist", async () => {
    mockDns({ "gmial.con/MX": dns(3), "gmial.con/A": dns(3) });
    await expect(checkEmailDomain("rafi@gmial.con")).resolves.toBe("no-mail");
  });

  it("stays neutral when DNS is unreachable", async () => {
    mockDns({});
    await expect(checkEmailDomain("rafi@ulab.edu.bd")).resolves.toBe("unknown");
  });

  it("treats implicit-MX domains as usable", async () => {
    mockDns({ "small.example/MX": dns(0), "small.example/A": dns(0, [{ type: 1, data: "203.0.113.9" }]) });
    await expect(checkEmailDomain("rafi@small.example")).resolves.toBe("ok");
  });

  it("returns unknown when the address has no domain", async () => {
    await expect(checkEmailDomain("rafi")).resolves.toBe("unknown");
  });
});
