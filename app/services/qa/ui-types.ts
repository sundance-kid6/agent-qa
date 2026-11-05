import type { summarize } from "./grader";
export type ReturnTypeSummary = ReturnType<typeof summarize> & {
  stable?: boolean;
};
