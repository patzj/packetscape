// Shapes shared by every chapter. A chapter is a few steps; each step has a
// short explanation, the RFC sections behind it, the bench's starting input,
// and a task the bench's real output is checked against.

/** An RFC section a step relies on. */
export interface Citation {
  readonly rfc: number;
  /** Section or appendix, such as "4.11" or "Appendix A". */
  readonly section: string;
  readonly title: string;
}

/** What a task check found in the bench's output. */
export interface TaskResult {
  readonly done: boolean;
  /** What the model produced, in a few words, for the learner to compare. */
  readonly detail: string;
}

export interface Task<Run> {
  /** The goal, phrased as something to do. */
  readonly goal: string;
  /** Checks the bench's output. Never compares against a stored answer. */
  readonly check: (run: Run) => TaskResult;
}

export interface Step<Input, Run> {
  /** Stable id, unique within the chapter; used for progress. */
  readonly id: string;
  readonly title: string;
  /** Paragraphs; text between backticks renders as code. */
  readonly text: readonly string[];
  readonly cite: readonly Citation[];
  /** The bench's input when the step opens. */
  readonly start: Input;
  readonly task?: Task<Run>;
}

export function rfcUrl(citation: Citation): string {
  const anchor = citation.section.startsWith("Appendix")
    ? `appendix-${citation.section.slice("Appendix ".length)}`
    : `section-${citation.section}`;
  return `https://www.rfc-editor.org/rfc/rfc${citation.rfc}#${anchor}`;
}

export function citationLabel(citation: Citation): string {
  const where = citation.section.startsWith("Appendix")
    ? citation.section
    : `§${citation.section}`;
  return `RFC ${citation.rfc} ${where}`;
}
