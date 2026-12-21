import {
  cleanTotalText,
  CUT_MILESTONES,
  cutEventText,
  isEditableDate,
  type CutDetailDto,
} from "@rlo/shared";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useCut, useStopCut } from "../../api/cuts";
import { useSalaryCap } from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { StatTile } from "../../components/StatTile";
import { shortDate } from "../../lib/format";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "../onboarding/ErrorNote";
import { CapHabitForm } from "../salary-cap/CapEditor";
import { PhaseList } from "../salary-cap/PhaseList";
import { CutActions, CutEventForm } from "./CutActions";
import { CutForm, SafetyNote } from "./CutForm";

const card = "space-y-3 rounded-xl border border-court-700 bg-court-900/70 p-5";
const heading = "font-display text-xl uppercase tracking-wider";
/** Log rows shown before "Show all". */
const FIRST_ROWS = 20;

/** One habit being quit: why, how it's going, and what makes it hard. */
export function CutPage() {
  const { id = "" } = useParams();
  const cut = useCut(id);
  if (cut.isPending) return <p className="pt-10 text-court-500">Loading…</p>;
  if (cut.isError) return <ErrorNote error={cut.error} />;
  return <CutDetail key={id} cut={cut.data} />;
}

function CutDetail({ cut }: { cut: CutDetailDto }) {
  const talk = useTalk();
  const navigate = useNavigate();
  const stop = useStopCut(cut.id);
  const cap = useSalaryCap();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { streaks } = cut;

  return (
    <div className="space-y-6 pt-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/habits#cuts" className="text-sm text-court-300 hover:text-neon">
            ← {talk.cuts}
          </Link>
          <h1 className="font-display text-4xl font-bold uppercase md:text-5xl">{cut.name}</h1>
          <p className="text-sm text-court-500">
            Quit on {shortDate(cut.startsOn)}, {cut.startsOn.slice(0, 4)}
          </p>
        </div>
        {!editing && !moving && (
          <div className="flex flex-wrap items-center gap-1 text-sm text-court-300">
            {confirming ? (
              <>
                Stop tracking? History is kept.
                <Button
                  variant="danger"
                  disabled={stop.isPending}
                  onClick={() =>
                    stop.mutate(undefined, { onSuccess: () => void navigate("/habits#cuts") })
                  }
                >
                  Yes, stop
                </Button>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setEditing(true)}>
                  Edit
                </Button>
                {cap.data && (
                  <Button variant="ghost" onClick={() => setMoving(true)}>
                    Move to {talk.salaryCap}
                  </Button>
                )}
                <Button variant="danger" onClick={() => setConfirming(true)}>
                  Stop tracking
                </Button>
              </>
            )}
          </div>
        )}
      </header>
      <ErrorNote error={stop.error} />
      {moving && cap.data && (
        <section className="space-y-3">
          <p className="text-sm text-court-300">
            For when some is fine again, within a weekly budget. This page's history is kept.
          </p>
          <CapHabitForm
            cut={cut}
            needsCap={cap.data.cap === null}
            onDone={() => setMoving(false)}
            onMoved={() => void navigate("/habits#salary-cap")}
          />
        </section>
      )}

      {editing ? (
        <CutForm
          cut={cut}
          today={cut.today}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {cut.reason && (
            <blockquote className="border-l-2 border-neon pl-4 text-lg">{cut.reason}</blockquote>
          )}
          {cut.note && <SafetyNote text={cut.note} />}
        </>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Days clean now" value={String(streaks.current)} />
        <StatTile label="Longest streak" value={String(streaks.best)} />
        <StatTile
          label="Clean days in all"
          value={`${streaks.clean}/${streaks.total}`}
          detail={cleanTotalText(streaks) ? undefined : "The first day isn't over yet"}
        />
        <StatTile label={talk.blocks} value={String(cut.blocks)} />
      </dl>

      <ul className="flex flex-wrap gap-2" aria-label="Milestones">
        {CUT_MILESTONES.map((m) => {
          const reached = streaks.best >= m.days;
          return (
            <li
              key={m.days}
              className={`rounded-full border px-3 py-1 text-sm ${reached ? "border-neon bg-neon/10 text-neon" : "border-court-700 text-court-500"}`}
            >
              {reached ? "✓ " : ""}
              {m.label}
              <span className="sr-only">{reached ? " reached" : " not reached yet"}</span>
            </li>
          );
        })}
      </ul>

      <section className={card}>
        <h2 className={heading}>Today</h2>
        {cut.day.slipped && <p className="text-sm text-court-300">A slip is logged today.</p>}
        <CutActions cut={cut} date={cut.today} today={cut.today} editable />
      </section>

      {cut.triggers.length > 0 && (
        <section className={card}>
          <h2 className={heading}>What sets it off</h2>
          {cut.pattern && <p>{cut.pattern}.</p>}
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-court-500">
              <tr>
                <th className="font-normal">Trigger</th>
                <th className="text-right font-normal">{talk.blocks}</th>
                <th className="text-right font-normal">Slips</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-court-800 tabular-nums">
              {cut.triggers.map((t) => (
                <tr key={t.trigger}>
                  <td className="py-1.5">{t.trigger}</td>
                  <td className="text-right">{t.blocks}</td>
                  <td className="text-right">{t.slips}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!cut.triggers.length && cut.pattern && (
        <section className={card}>
          <h2 className={heading}>What sets it off</h2>
          <p>{cut.pattern}.</p>
        </section>
      )}

      <CutLog cut={cut} />
      <PhaseList phases={cut.before} />
    </div>
  );
}

function CutLog({ cut }: { cut: CutDetailDto }) {
  const talk = useTalk();
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = [
    ...cut.events.map((event) => ({ key: event.id, date: event.date, event })),
    ...cut.otherSlips.map((date) => ({ key: date, date, event: null })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return null;
  return (
    <section className={card}>
      <h2 className={heading}>Log</h2>
      <ul className="divide-y divide-court-800 text-sm">
        {(all ? rows : rows.slice(0, FIRST_ROWS)).map(({ key, date, event }) =>
          event && editing === key ? (
            <li key={key} className="py-2">
              <CutEventForm cut={cut} event={event} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={key} className="flex items-baseline gap-3 py-2">
              <span className="w-16 shrink-0 text-court-500">{shortDate(date)}</span>
              <span className={event?.kind === "block" ? "text-neon" : "text-flare"}>
                {event?.kind === "block" ? talk.blockAction : "Slip"}
              </span>
              <span className="min-w-0 flex-1 break-words text-court-300">
                {event ? cutEventText(event) : ""}
              </span>
              {event && isEditableDate(date, cut.today) && (
                <button
                  type="button"
                  onClick={() => setEditing(key)}
                  className="text-court-300 hover:text-neon"
                >
                  Edit
                </button>
              )}
            </li>
          ),
        )}
      </ul>
      {!all && rows.length > FIRST_ROWS && (
        <Button variant="ghost" onClick={() => setAll(true)}>
          Show all {rows.length}
        </Button>
      )}
    </section>
  );
}
