import { CLOSING_MINUTE, OPERATING_SLOT_COUNT } from "../utils/operatingHours";
import "./coach-calendar.css";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarDays,
} from "lucide-react";
import { Page, Button, Card } from "../components/UI";
import { SegmentedControl } from "../components/Interactions";
import { ActionRequiredIndicator } from "../components/operational-actions/OperationalActionUI";
import {
  AvailabilityDialog,
  type CoachBlock,
  type SelectedSlot,
} from "../components/coach/AvailabilityDialog";
import { bookingClock } from "../utils/bookingTime";
import { useBookingClock } from "../hooks/useBookingClock";
import { useBookingRevision } from "../hooks/useBookingRevision";
import { get } from "../api";
import { calendarEvents, parse, key, at, add, monday, clock, type CalendarData, type Event } from "../components/coach/calendarModel";
export function CoachCalendar() {
  const location = useLocation();
  const parameters = new URLSearchParams(location.search);
  const requestedView = parameters.get('view'), requestedDate = parameters.get('date');
  const now = useBookingClock(),
    revision = useBookingRevision();
  const [date, setDate] = useState(() => at(bookingClock().date)),
    [view, setView] = useState<"day" | "week" | "month">(() =>
      requestedView === 'day' || requestedView === 'week' || requestedView === 'month'
        ? requestedView : window.matchMedia("(max-width:600px)").matches ? "day" : "week",
    );
  const [data, setData] = useState<CalendarData>({ coach: null, bookings: [] }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [filter, setFilter] = useState("scheduled");
  const [selected, setSelected] = useState<SelectedSlot[]>([]),
    [dialog, setDialog] = useState<{ block?: CoachBlock } | null>(null);
  useEffect(() => {
    if (requestedView === 'day' || requestedView === 'week' || requestedView === 'month') setView(requestedView);
    if (requestedDate === 'today') setDate(at(bookingClock().date));
    if (requestedView || requestedDate === 'today') setSelected([]);
  }, [requestedView, requestedDate, location.key]);
  const monthStart = new Date(date.getFullYear(), date.getMonth(), 1),
    monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  // Include bounding weeks so week navigation has complete schedule data.
  const from = key(monday(monthStart)),
    to = key(add(monday(monthEnd), 6));
  useEffect(() => {
    let live = true;
    setLoading(true);
    void get<CalendarData>(`/coach/calendar?start=${from}&end=${to}`)
      .then((value) => {
        if (live) {
          setData(value);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(e.message || "Could not load calendar.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [from, to, revision, retry]);
  const events = useMemo(() => calendarEvents(data), [data]);
  const week = Array.from({ length: 7 }, (_, i) => add(monday(date), i));
  const visible = events.filter(
    (e) =>
      filter === "all" ||
      (filter === "scheduled" && e.tone !== "cancelled") ||
      (filter === "private" && !!e.bookingId) ||
      (filter === "pending" && e.tone === "pending") ||
      (filter === "blocked" && !!e.block),
  );
  const daily = visible.filter((e) => e.date === key(date));
  const navigate = (step: number) => {
    setSelected([]);
    setDate((d) =>
      view === "month"
        ? new Date(d.getFullYear(), d.getMonth() + step, 1)
        : add(d, step * (view === "week" ? 7 : 1)),
    );
  };
  const selectable = (ds: string, start: number) => {
    if (ds < now.date || (ds === now.date && start <= now.minute)) return false;
    if (
      events.some(
        (e) =>
          e.date === ds &&
          e.tone !== "cancelled" &&
          start < e.end &&
          e.start < start + 60,
      )
    )
      return false;
    const hours = data.workingHours || [];
    if (!hours.length) return true;
    const day = at(ds).getDay(),
      names = [
        "sunday",
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
      ];
    return hours.some(
      (h) =>
        h.active &&
        [names[day], names[day].slice(0, 3), String(day)].includes(
          h.day.toLowerCase().trim(),
        ) &&
        parse(h.start) <= start &&
        parse(h.end) >= start + 60,
    );
  };
  const select = (ds: string, start: number) =>
    setSelected((previous) =>
      previous.some((s) => s.date === ds && s.startMinute === start)
        ? previous.filter((s) => s.date !== ds || s.startMinute !== start)
        : [
            ...previous,
            { date: ds, startMinute: start, endMinute: start + 60 },
          ],
    );
  const eventContent = (e: Event) => (
    <>
      <span className="coach-event-time">
        {clock(e.start)}–{clock(e.end)}
      </span>
      <strong>{e.title}</strong>
      <span>{e.subtitle}</span>
      <small>{e.status}</small>
    </>
  );
  const eventLink = (e: Event) =>
    e.block ? (
      <button
        type="button"
        className="coach-event-link"
        onClick={() => setDialog({ block: e.block })}
        aria-label={`Edit ${e.status}: ${e.title}`}
      >
        {eventContent(e)}
      </button>
    ) : (
      <Link className="coach-event-link" to={e.href!} aria-label={`${clock(e.start)}–${clock(e.end)} · ${e.title} · ${e.subtitle} · ${e.status}`}>
        {eventContent(e)}
      </Link>
    );
  const label =
    view === "month"
      ? date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : view === "week"
        ? `${week[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${week[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
        : date.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          });
  return (
    <Page title="Coach schedule & availability" eyebrow="My coaching workspace" showTrail={false}>
      <div className="coach-calendar">
        <div className="coach-calendar-heading">
          <Button onClick={() => setDialog({})} disabled={loading || !!error}>
            <Plus size={14} />
            Block unavailable time
          </Button>
        </div>
        {error && (
          <p role="alert" className="coach-calendar-error">
            {error}
            <Button variant="secondary" onClick={() => setRetry((x) => x + 1)}>
              Retry
            </Button>
          </p>
        )}
        <section className="coach-calendar-frame" aria-label="Calendar workspace">
        <Card className="coach-calendar-controls">
          <div className="coach-calendar-toolbar">
            <SegmentedControl
              label="Calendar view"
              value={view}
              onChange={setView}
              options={(["day", "week", "month"] as const).map((value) => ({
                value,
                label: `${value[0].toUpperCase() + value.slice(1)} view`,
              }))}
            />
            <div className="coach-calendar-navigation">
              <Button
                variant="secondary"
                onClick={() => {
                  setDate(at(now.date));
                  setView("day");
                  setSelected([]);
                }}
              >
                Today
              </Button>
              <Button
                variant="ghost"
                aria-label="Previous"
                onClick={() => navigate(-1)}
              >
                <ChevronLeft size={18} />
              </Button>
              <h2><span className="coach-calendar-label-full">{label}</span><span className="coach-calendar-label-short">{view === "day" ? date.toLocaleDateString("en-GB", {day:"numeric",month:"short",year:"numeric"}) : view === "week" ? `${week[0].toLocaleDateString("en-GB",{day:"numeric",month:"short"})} – ${week[6].toLocaleDateString("en-GB",{day:"numeric",month:"short"})}` : label}</span></h2>
              <Button
                variant="ghost"
                aria-label="Next"
                onClick={() => navigate(1)}
              >
                <ChevronRight size={18} />
              </Button>
              <label className="coach-calendar-date-picker" title="Choose calendar date"><CalendarDays size={16} aria-hidden="true"/>
              <input
                type="date"
                aria-label="Calendar date"
                value={key(date)}
                onChange={(e) => {
                  if (e.target.value) {
                    setDate(at(e.target.value));
                    setSelected([]);
                  }
                }}
              /></label>
            </div>
          </div>
          <div
            className="coach-calendar-filters"
            role="group"
            aria-label="Filter activities"
          >
            {[
              ["scheduled", "Schedule"],
              ["all", "All activities"],
              ["private", "Private courses"],
              ["pending", "Pending requests"],
              ["blocked", "Blocked time"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="coach-mobile-filter">Activities
            <select aria-label="Calendar activity" value={filter} onChange={event=>setFilter(event.target.value)}>
              <option value="scheduled">Schedule</option><option value="all">All activities</option><option value="private">Private courses</option><option value="pending">Pending requests</option><option value="blocked">Blocked time</option>
            </select>
          </label>

        </Card>
        {selected.length > 0 && (
          <div className="coach-selection" role="status">
            <strong>{selected.length} slots selected</strong>
            <Button onClick={() => setDialog({})}>Block selected slots</Button>
            <Button variant="ghost" onClick={() => setSelected([])}>
              Clear
            </Button>
          </div>
        )}
        {loading && <p role="status">Refreshing schedule…</p>}
        {view === "day" ? (
          <Card className="coach-focus">
            <div className="coach-focus-heading">
              <div>
                <h2>Daily agenda</h2>
              </div>
              <div className="coach-focus-days">
                {week.map((d) => (
                  <button
                    key={key(d)}
                    aria-pressed={key(d) === key(date)}
                    onClick={() => setDate(d)}
                  >
                    {d.toLocaleDateString("en-GB", {
                      weekday: "short",
                      day: "numeric",
                    })}
                  </button>
                ))}
              </div>
            </div>
            {!loading && !error && !daily.length && (
              <div className="coach-calendar-empty">
                <CalendarDays size={30} />
                <h3>No activities scheduled</h3>
                <p>You have no scheduled activities for this day.</p>
              </div>
            )}
            <div className="coach-focus-list">
              {!loading && !error && daily.map((e) => (
                <article
                  key={e.id}
                  data-tone={e.tone}
                  className="coach-focus-event"
                  data-current={
                    (e.date === now.date &&
                      e.start <= now.minute &&
                      e.end > now.minute) ||
                    undefined
                  }
                >
                  {eventLink(e)}
                  <div>
                    {e.date === now.date &&
                      e.end > now.minute &&
                      !["cancelled", "blocked", "off-duty"].includes(
                        e.tone,
                      ) && (
                        <b className="coach-live-label">
                          {e.start <= now.minute ? "Ongoing" : "Upcoming"}
                        </b>
                      )}
                    {e.bookingId && (
                      <ActionRequiredIndicator
                        bookingId={e.bookingId}
                        compact
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          </Card>
        ) : view === "month" ? (
          <Card className="coach-month">
            <div className="coach-month-grid">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <b key={d}>{d}</b>
              ))}
              {Array.from({ length: (monthStart.getDay() + 6) % 7 }, (_, i) => (
                <div key={`pad-${i}`} />
              ))}
              {Array.from({ length: monthEnd.getDate() }, (_, i) => {
                const d = new Date(date.getFullYear(), date.getMonth(), i + 1),
                  ds = key(d),
                  items = visible.filter((e) => e.date === ds);
                return (
                  <button
                    className="coach-month-cell"
                    data-today={ds === now.date || undefined}
                    key={ds}
                    onClick={() => {
                      setDate(d);
                      setView("day");
                    }}
                  >
                    <b>{i + 1}</b>
                    {items.slice(0, 3).map((e) => (
                      <span key={e.id} data-tone={e.tone}>
                        {clock(e.start)} {e.title}
                      </span>
                    ))}
                    {items.length > 3 && (
                      <small>+{items.length - 3} more</small>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
        ) : (
          <Card className="coach-week">
            <div className="coach-week-days" role="group" aria-label="Choose a day in this week">
              {week.map(day=>{
                const ds=key(day),count=visible.filter(event=>event.date===ds).length;
                const selection=selected.filter(slot=>slot.date===ds).length;
                return <button key={ds} type="button" aria-pressed={ds===key(date)}
                  aria-label={`Show ${day.toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}, ${count} activities${selection?`, ${selection} selected slots`:''}`}
                  data-today={ds===now.date||undefined} data-has-selection={selection>0||undefined}
                  onClick={()=>setDate(day)}>
                  <span>{day.toLocaleDateString("en-GB",{weekday:"short"})}</span><b>{day.getDate()}</b><i aria-hidden="true" data-busy={count>0||undefined}/>
                </button>;
              })}
            </div>
            <div
              className="coach-week-scroll"
              role="region"
              aria-label="Weekly availability. Select available slots to block time."
              tabIndex={0}
            >
              <div className="coach-week-inner">
                <div className="coach-week-selected-heading"><span>MMT</span><strong>{date.toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"short",year:"numeric"})}</strong></div>
                <div className="coach-week-heading">
                  <span>MMT</span>
                  {week.map((d) => (
                    <button
                      key={key(d)}
                      data-today={key(d) === now.date || undefined}
                      onClick={() => {
                        setDate(d);
                        setView("day");
                      }}
                    >
                      {d.toLocaleDateString("en-GB", { weekday: "short" })}
                      <b>{d.getDate()}</b>
                    </button>
                  ))}
                </div>
                <div className="coach-week-grid">
                  <div>
                    {Array.from({ length: OPERATING_SLOT_COUNT }, (_, i) => (
                      <span className="coach-hour" key={i}>
                        {clock(360 + i * 60)}
                      </span>
                    ))}
                  </div>
                  {week.map((d) => {
                    const ds = key(d);
                    return (
                      <div className="coach-day-column" key={ds} data-selected-day={ds===key(date)||undefined}>
                        {Array.from({ length: OPERATING_SLOT_COUNT }, (_, i) => {
                          const start = 360 + i * 60,
                            available = selectable(ds, start);
                          return (
                            <button
                              key={i}
                              className="coach-slot"
                              disabled={!available || loading || !!error}
                              aria-label={`${ds}, ${clock(start)}–${clock(start + 60)}, ${available ? "available" : "unavailable"}`}
                              aria-pressed={selected.some(
                                (s) => s.date === ds && s.startMinute === start,
                              )}
                              onClick={() => select(ds, start)}
                            />
                          );
                        })}
                        {visible
                          .filter((e) => e.date === ds)
                          .map((e) => (
                            <article
                              key={e.id}
                              className="coach-timetable-event"
                              data-tone={e.tone}
                              style={{
                                top: `calc(${(e.start - 360) / 60} * var(--coach-hour-height, 40px))`,
                                height: `max(24px, calc(${(e.end - e.start) / 60} * var(--coach-hour-height, 40px) - 3px))`,
                              }}
                            >
                              {eventLink(e)}
                              {e.bookingId && (
                                <ActionRequiredIndicator
                                  bookingId={e.bookingId}
                                  compact
                                />
                              )}
                            </article>
                          ))}
                        {ds === now.date &&
                          now.minute >= 360 &&
                          now.minute < CLOSING_MINUTE && (
                            <div
                              aria-label="Current time"
                              className="coach-now-line"
                              style={{ top: `calc(${(now.minute - 360) / 60} * var(--coach-hour-height, 40px))` }}
                            />
                          )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>
        )}
        </section>
        {dialog && (
          <AvailabilityDialog
            date={key(date)}
            selected={selected}
            block={dialog.block}
            onClose={() => setDialog(null)}
            onSaved={() => {
              setDialog(null);
              setSelected([]);
              setRetry((x) => x + 1);
            }}
          />
        )}
      </div>
    </Page>
  );
}
