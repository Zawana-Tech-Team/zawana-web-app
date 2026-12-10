import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ListFilter } from "lucide-react";
import { Button } from "./UI";
import { categoryLabel } from "./BadmintonCategoryField";

export function AttendanceRecordFilters({
  from,
  to,
  category,
  onDates,
  onCategory,
}: {
  from: string;
  to: string;
  category: string;
  onDates: (from: string, to: string) => void;
  onCategory: (category: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector("input")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <div
        className="attendance-date-dropdown"
        ref={root}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            close();
          }
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget &&
            !event.currentTarget.contains(event.relatedTarget as Node)
          )
            setOpen(false);
        }}
      >
        <button
          type="button"
          ref={trigger}
          className="attendance-button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setDraftFrom(from);
            setDraftTo(to);
            setError("");
            setOpen((value) => !value);
          }}
        >
          <CalendarDays size={15} aria-hidden="true" />
          Filter by date
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        {open && (
          <form
            id={panelId}
            className="attendance-date-panel"
            aria-label="Date filter"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draftFrom || !draftTo || draftFrom > draftTo) {
                setError("Choose an end date on or after the start date.");
                return;
              }
              onDates(draftFrom, draftTo);
              close();
            }}
          >
            <div className="attendance-filter-fields">
              <label>
                From date
                <input
                  type="date"
                  required
                  value={draftFrom}
                  onChange={(event) => {
                    setDraftFrom(event.target.value);
                    setError("");
                  }}
                />
              </label>
              <label>
                To date
                <input
                  type="date"
                  required
                  value={draftTo}
                  onChange={(event) => {
                    setDraftTo(event.target.value);
                    setError("");
                  }}
                />
              </label>
              {error && <p role="alert">{error}</p>}
            </div>
            <footer>
              <Button type="button" variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit">Apply filters</Button>
            </footer>
          </form>
        )}
      </div>
      <label className="attendance-button attendance-category-select">
        <ListFilter size={15} aria-hidden="true" />
        <select
          aria-label="Category filter"
          value={category}
          onChange={(event) => onCategory(event.target.value)}
        >
          <option value="">Filter by category</option>
          {["FOUNDATION", "SOCIAL", "PATHWAY"].map((code) => (
            <option key={code} value={code}>
              {categoryLabel(code)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
