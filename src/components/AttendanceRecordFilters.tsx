import { useState } from "react";
import { CalendarDays, ListFilter, X } from "lucide-react";
import { DialogSurface } from "./Interactions";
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
  const [open, setOpen] = useState<"date" | "category" | null>(null);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [draftCategory, setDraftCategory] = useState(category);
  const [error, setError] = useState("");
  const close = () => setOpen(null);
  return (
    <>
      <button
        type="button"
        className="attendance-button"
        aria-haspopup="dialog"
        onClick={() => {
          setDraftFrom(from);
          setDraftTo(to);
          setError("");
          setOpen("date");
        }}
      >
        <CalendarDays size={15} aria-hidden="true" />
        Filter by date
      </button>
      <button
        type="button"
        className="attendance-button"
        aria-haspopup="dialog"
        onClick={() => {
          setDraftCategory(category);
          setOpen("category");
        }}
      >
        <ListFilter size={15} aria-hidden="true" />
        Filter by category
        {category && (
          <span className="attendance-filter-value">
            {categoryLabel(category)}
          </span>
        )}
      </button>
      {open && (
        <DialogSurface
          title={
            open === "date"
              ? "Filter attendance by date"
              : "Filter attendance by category"
          }
          onClose={close}
          className="attendance-filter-dialog"
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (open === "date") {
                if (!draftFrom || !draftTo || draftFrom > draftTo) {
                  setError("Choose an end date on or after the start date.");
                  return;
                }
                onDates(draftFrom, draftTo);
              } else onCategory(draftCategory);
              close();
            }}
          >
            <header>
              <h2>
                {open === "date" ? "Filter by date" : "Filter by category"}
              </h2>
              <button type="button" aria-label="Close filters" onClick={close}>
                <X size={18} />
              </button>
            </header>
            {open === "date" ? (
              <div className="attendance-filter-fields">
                <p>Choose the same start and end date to see one day.</p>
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
            ) : (
              <div className="attendance-filter-fields">
                <label>
                  Category
                  <select
                    aria-label="Category filter"
                    value={draftCategory}
                    onChange={(event) => setDraftCategory(event.target.value)}
                  >
                    <option value="">All categories</option>
                    {["FOUNDATION", "SOCIAL", "PATHWAY"].map((code) => (
                      <option key={code} value={code}>
                        {categoryLabel(code)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <footer>
              <Button type="button" variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit">Apply filters</Button>
            </footer>
          </form>
        </DialogSurface>
      )}
    </>
  );
}
