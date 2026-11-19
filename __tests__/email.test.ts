import { EMAIL_RE, isUlabEmail, normalizeEmail } from "@/lib/email";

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

describe("campus email rule", () => {
  it("accepts only the ULAB domain", () => {
    expect(isUlabEmail("nusrat@ulab.edu.bd")).toBe(true);
    expect(isUlabEmail("  Nusrat@ULAB.EDU.BD ")).toBe(true);
  });
  it("rejects other mail providers and typo domains", () => {
    expect(isUlabEmail("nusrat@gmail.com")).toBe(false);
    expect(isUlabEmail("nusrat@ulab.edu")).toBe(false);
    expect(isUlabEmail("nusrat@notulab.edu.bd")).toBe(false);
    expect(isUlabEmail("nusrat@ulab.edu.bd.evil.com")).toBe(false);
    expect(isUlabEmail("nusrat")).toBe(false);
  });
});
