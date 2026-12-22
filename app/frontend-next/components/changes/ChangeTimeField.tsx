import { useId } from "react";
import type { ChangeTime, ChangeTimeInput } from "@/lib/change-schedule";

type ChangeTimeFieldProps = {
  label: string;
  time: ChangeTime;
  onChange: (input: ChangeTimeInput) => void;
};

export function ChangeTimeField({ label, time, onChange }: ChangeTimeFieldProps) {
  const id = useId();
  const repeated = time.options.length > 1;
  const occurrenceRequired = repeated && !time.occurrence;
  const hint = time.error ? id : undefined;
  return (
    <div className="min-w-0 space-y-2">
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-ink-600">{label}</span>
        <input
          type="datetime-local"
          className="input-base"
          value={time.local}
          aria-describedby={hint}
          aria-invalid={Boolean(time.error) && !occurrenceRequired}
          onChange={({ currentTarget }) => onChange({ local: currentTarget.value })}
        />
      </label>
      {repeated && (
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink-600">{label} occurrence</span>
          <select
            className="input-base"
            value={time.occurrence}
            aria-describedby={hint}
            aria-invalid={occurrenceRequired}
            onChange={({ currentTarget }) => onChange({ local: time.local, occurrence: currentTarget.value })}
          >
            <option value="" disabled>Choose occurrence</option>
            {time.options.map((option, index) => (
              <option key={option.toISOString()} value={option.toISOString()}>
                {index === 0 ? "First" : "Second"} ({option.toISOString().slice(11, 16)} UTC)
              </option>
            ))}
          </select>
        </label>
      )}
      {time.error && <p id={id} role="alert" className="text-xs text-semantic-danger">{time.error}</p>}
    </div>
  );
}
