import { describe, expect, it } from "vitest";
import { mapOnlineCompilerJUnitResult, OnlineCompilerError } from "@/lib/judge/onlinecompiler";

describe("mapOnlineCompilerJUnitResult", () => {
  it("maps JUnit statuses without retaining test names or assertion messages", () => {
    const mapped = mapOnlineCompilerJUnitResult({
      verdict: "failed",
      passed: 1,
      total: 3,
      score: 33.33,
      tests: [{ status: "passed" }, { status: "failed" }, { status: "error" }],
      run: { time: "1.25" },
    });

    expect(mapped).toEqual({
      verdictCode: "WA",
      cases: [
        { ordinal: 1, verdictCode: "AC" },
        { ordinal: 2, verdictCode: "WA" },
        { ordinal: 3, verdictCode: "RE" },
      ],
      passed: 1,
      total: 3,
      score: 33.33,
      runtimeMs: 1250,
    });
  });

  it("represents compilation failures without exposing provider diagnostics", () => {
    const mapped = mapOnlineCompilerJUnitResult({
      verdict: "compilation_error",
      passed: 0,
      total: 0,
      tests: [],
    });

    expect(mapped.verdictCode).toBe("CE");
    expect(mapped.cases).toEqual([{ ordinal: 1, verdictCode: "CE" }]);
  });

  it("rejects a grader that reports acceptance without any tests", () => {
    expect(() =>
      mapOnlineCompilerJUnitResult({
        verdict: "accepted",
        passed: 0,
        total: 0,
        tests: [],
      }),
    ).toThrow(OnlineCompilerError);
  });
});
