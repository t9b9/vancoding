import type { JudgeVerdictCode } from "@/lib/submissions/types";
import { z } from "zod";

const responseSchema = z.object({
  verdict: z.string(),
  score: z.number().nullable().optional(),
  passed: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
  tests: z.array(
    z.object({
      status: z.enum(["passed", "failed", "error", "skipped"]),
    }),
  ),
  run: z
    .object({
      time: z.union([z.number(), z.string()]).optional(),
    })
    .optional(),
});

export type OnlineCompilerJUnitResult = {
  verdictCode: JudgeVerdictCode;
  cases: Array<{ ordinal: number; verdictCode: JudgeVerdictCode }>;
  passed: number;
  total: number;
  score: number | null;
  runtimeMs: number | null;
};

export class OnlineCompilerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OnlineCompilerError";
  }
}

export async function runOnlineCompilerJUnit({
  apiKey,
  sourceCode,
  studentFileName,
  testSource,
  externalRef,
}: {
  apiKey: string | undefined;
  sourceCode: string;
  studentFileName: string;
  testSource: string;
  externalRef: string;
}): Promise<OnlineCompilerJUnitResult> {
  if (!apiKey) {
    throw new OnlineCompilerError("ONLINECOMPILER_API_KEY is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 65_000);
  let response: Response;
  try {
    response = await fetch("https://api.onlinecompiler.io/api/run-tests/", {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": externalRef,
      },
      body: JSON.stringify({
        compiler: "openjdk-25-tests",
        suite: { preset: "junit" },
        files: [
          { name: studentFileName, content: sourceCode },
          { name: "OpenSolveGraderTest.java", content: testSource },
        ],
        external_ref: externalRef,
      }),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new OnlineCompilerError("OnlineCompiler request timed out.");
    }
    throw new OnlineCompilerError("Could not reach OnlineCompiler.");
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new OnlineCompilerError(`OnlineCompiler returned HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new OnlineCompilerError("OnlineCompiler returned invalid JSON.");
  }

  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new OnlineCompilerError("OnlineCompiler returned an unsupported result.");
  }
  return mapOnlineCompilerJUnitResult(parsed.data);
}

export function mapOnlineCompilerJUnitResult(
  result: z.infer<typeof responseSchema>,
): OnlineCompilerJUnitResult {
  const cases = result.tests.map((test, index) => ({
    ordinal: index + 1,
    verdictCode: mapTestStatus(test.status),
  }));
  const total = result.total ?? cases.length;
  const passed = result.passed ?? cases.filter((test) => test.verdictCode === "AC").length;
  const overallCode = mapOverallVerdict(result.verdict);
  if (
    passed > total ||
    (result.total !== undefined && result.tests.length > 0 && result.tests.length !== result.total)
  ) {
    throw new OnlineCompilerError("OnlineCompiler returned inconsistent test counts.");
  }
  if (total === 0 && overallCode === "AC") {
    throw new OnlineCompilerError("The JUnit grader did not define any tests.");
  }

  if (cases.length === 0) {
    cases.push({ ordinal: 1, verdictCode: overallCode });
  } else if (
    (overallCode === "AC" && cases.some((test) => test.verdictCode !== "AC")) ||
    (overallCode !== "AC" && cases.every((test) => test.verdictCode === "AC"))
  ) {
    throw new OnlineCompilerError("OnlineCompiler returned inconsistent test results.");
  }

  const runtimeSeconds =
    typeof result.run?.time === "number" ? result.run.time : Number(result.run?.time);

  return {
    verdictCode:
      overallCode === "AC"
        ? "AC"
        : (cases.find((test) => test.verdictCode !== "AC")?.verdictCode ?? overallCode),
    cases,
    passed,
    total,
    score: result.score ?? null,
    runtimeMs: Number.isFinite(runtimeSeconds) ? Math.round(runtimeSeconds * 1000) : null,
  };
}

function mapTestStatus(status: "passed" | "failed" | "error" | "skipped"): JudgeVerdictCode {
  switch (status) {
    case "passed":
      return "AC";
    case "failed":
      return "WA";
    case "error":
    case "skipped":
      return "RE";
  }
}

function mapOverallVerdict(verdict: string): JudgeVerdictCode {
  switch (verdict) {
    case "accepted":
      return "AC";
    case "compilation_error":
      return "CE";
    case "time_limit_exceeded":
      return "TLE";
    case "memory_limit_exceeded":
      return "MLE";
    case "failed":
      return "WA";
    default:
      return "RE";
  }
}
