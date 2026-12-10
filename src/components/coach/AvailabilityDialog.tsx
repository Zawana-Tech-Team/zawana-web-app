import { CLOSING_MINUTE } from "../../utils/operatingHours";
import { useState } from "react";
import { StaffDialog } from "../StaffDialog";
import { Button } from "../UI";
import { del, patch, post } from "../../api";
export type CoachBlock = {
  id: string;
  date: string;
  startMinute: number;
  endMinute: number;
  kind: "BLOCKED" | "OFF_DUTY";
  reason: string;
  revision: number;
};
export type SelectedSlot = {
  date: string;
  startMinute: number;
  endMinute: number;
};
const clock = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export function AvailabilityDialog({
  date,
  selected,
  block,
  onClose,
  onSaved,
}: {
  date: string;
  selected: SelectedSlot[];
  block?: CoachBlock;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [from, setFrom] = useState(block?.date ?? date),
    [through, setThrough] = useState(block?.date ?? date);
  const [start, setStart] = useState(
      clock(block?.startMinute ?? selected[0]?.startMinute ?? 360),
    ),
    [end, setEnd] = useState(
      clock(block?.endMinute ?? selected[0]?.endMinute ?? 420),
    );
  const [kind, setKind] = useState(block?.kind ?? "BLOCKED"),
    [reason, setReason] = useState(block?.reason ?? "");
  const [allDay, setAllDay] = useState(false),
    [useSelection, setUseSelection] = useState(!block && selected.length > 0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      let slots = selected;
      if (!useSelection) {
        if (
          !from ||
          !through ||
          from > through ||
          Date.parse(through) - Date.parse(from) > 89 * 86400000
        )
          throw new Error("Choose a date range of at most 90 days.");
        slots = [];
        for (let d = Date.parse(from); d <= Date.parse(through); d += 86400000)
          slots.push({
            date: new Date(d).toISOString().slice(0, 10),
            startMinute: allDay ? 360 : minutes(start),
            endMinute: allDay ? CLOSING_MINUTE : minutes(end),
          });
      }
      if (
        !slots.length ||
        slots.some(
          (s) =>
            !Number.isFinite(s.startMinute) ||
            !Number.isFinite(s.endMinute) ||
            s.startMinute >= s.endMinute,
        )
      )
        throw new Error("Choose a valid time range.");
      const input = { slots, kind, reason };
      if (block)
        await patch(`/coach/availability/blocks/${block.id}`, {
          ...input,
          revision: block.revision,
        });
      else await post("/coach/availability/blocks", input);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save availability.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!block) return;
    setBusy(true);
    setError("");
    try {
      await del(`/coach/availability/blocks/${block.id}`, {
        revision: block.revision,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove period.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <StaffDialog
      title={block ? "Edit unavailable time" : "Block unavailable time"}
      eyebrow="MY COACHING WORKSPACE"
      onClose={onClose}
      busy={busy}
      feedback={error ? <p role="alert">{error}</p> : undefined}
      footer={
        <>
          {block && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              Remove period
            </Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save availability
          </Button>
        </>
      }
    >
      <div className="coach-availability-form">
        <p>
          Existing bookings and scheduled activities are protected. All times
          are in Yangon time.
        </p>
        {!block && selected.length > 0 && (
          <label className="coach-check">
            <input
              type="checkbox"
              checked={useSelection}
              onChange={(e) => setUseSelection(e.target.checked)}
            />
            Use {selected.length} selected time slots
          </label>
        )}
        {!useSelection && (
          <>
            <div className="coach-form-row">
              <label>
                From date
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    if (e.target.value > through) setThrough(e.target.value);
                  }}
                />
              </label>
              {!block && (
                <label>
                  Through date
                  <input
                    type="date"
                    min={from}
                    value={through}
                    onChange={(e) => setThrough(e.target.value)}
                  />
                </label>
              )}
            </div>
            <label className="coach-check">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => {
                  setAllDay(e.target.checked);
                  if (e.target.checked) setKind("OFF_DUTY");
                }}
              />
              Entire day · 06:00–22:00
            </label>
            {!allDay && (
              <div className="coach-form-row">
                <label>
                  Start time
                  <input
                    type="time"
                    min="06:00"
                    max="22:00"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  End time
                  <input
                    type="time"
                    min="06:00"
                    max="22:00"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
            )}
          </>
        )}
        <label>
          Period type
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as CoachBlock["kind"])}
          >
            <option value="BLOCKED">Blocked</option>
            <option value="OFF_DUTY">Off-duty</option>
          </select>
        </label>
        <label>
          Reason (optional)
          <input
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example, rest or personal time"
          />
        </label>
      </div>
    </StaffDialog>
  );
}
