import { Button } from "@/components/ui/Button";
import { ListText } from "@/components/ui/DataList";
import type { Problem } from "@/lib/types";

type ProblemControlProps = {
  problem: Problem;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

function problemLabel(problem: Problem) {
  return `${problem.title} (${problem.id.slice(0, 8).toUpperCase()})`;
}

export function ProblemTitle({ problem, onView }: Pick<ProblemControlProps, "problem" | "onView">) {
  return (
    <button
      type="button"
      aria-label={`View ${problemLabel(problem)}`}
      aria-haspopup="dialog"
      className="group block min-h-11 w-full min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
      onClick={onView}
    >
      <ListText text={problem.title} lines={2} className="text-sm font-semibold leading-5 text-semantic-primary underline-offset-2 group-hover:underline" />
      <span className="mt-1 block font-mono text-[11px] text-ink-500">{problem.id.slice(0, 8).toUpperCase()}</span>
    </button>
  );
}

export function ProblemActions({ problem, onEdit, onDelete }: Omit<ProblemControlProps, "onView">) {
  const label = problemLabel(problem);
  return (
    <div className="flex flex-wrap justify-end gap-2 md:gap-1">
      <Button
        size="sm"
        variant="secondary"
        className="flex-1 sm:min-h-11 md:min-h-8 md:flex-none md:px-2"
        aria-label={`Edit ${label}`}
        aria-haspopup="dialog"
        onClick={onEdit}
      >
        Edit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="flex-1 sm:min-h-11 text-rust-600 hover:bg-rust-400/10 hover:text-rust-600 md:min-h-8 md:flex-none md:px-2"
        aria-label={`Delete ${label}`}
        aria-haspopup="dialog"
        onClick={onDelete}
      >
        Delete
      </Button>
    </div>
  );
}
