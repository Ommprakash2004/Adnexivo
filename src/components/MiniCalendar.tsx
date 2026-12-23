import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AgencyTask } from "../types/domain";

interface MiniCalendarProps {
  tasks: AgencyTask[];
  onViewAll: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function MiniCalendar({ tasks, onViewAll }: MiniCalendarProps) {
  // Default to December 2026 to align with seeded demo tasks
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(11);
  const [selectedDay, setSelectedDay] = useState<number>(23);

  const taskDueSet = useMemo(() => {
    const map = new Map<string, AgencyTask[]>();
    for (const t of tasks) {
      if (t.completed) continue;
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [tasks]);

  const cells = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    // Monday-start offset (0=Mon .. 6=Sun)
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const list: Array<{ day: number; current: boolean; iso: string }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const pm = month === 0 ? 11 : month - 1;
      const py = month === 0 ? year - 1 : year;
      list.push({
        day: d,
        current: false,
        iso: `${py}-${String(pm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      list.push({
        day: d,
        current: true,
        iso: `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }

    const trailing = list.length % 7 === 0 ? 0 : 7 - (list.length % 7);
    for (let d = 1; d <= trailing; d++) {
      const nm = month === 11 ? 0 : month + 1;
      const ny = month === 11 ? year + 1 : year;
      list.push({
        day: d,
        current: false,
        iso: `${ny}-${String(nm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }

    return list;
  }, [year, month]);

  const selectedIso = `${year}-${String(month + 1).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
  const selectedTasks = taskDueSet.get(selectedIso) ?? [];

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col h-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-white font-display">Calendar</h2>
        <button
          type="button"
          onClick={onViewAll}
          className="text-xs text-slate-400 hover:text-blue-400 transition-colors cursor-pointer"
        >
          View all →
        </button>
      </div>

      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-slate-100">
          {MONTHS[month]} {year}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Previous month"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Next month"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
        {WEEKDAYS.map((wd) => (
          <span key={wd} className="text-[11px] font-medium text-slate-500 py-1">
            {wd}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {cells.map((cell) => {
          const isSelected = cell.current && cell.day === selectedDay;
          const hasTasks = taskDueSet.has(cell.iso);
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => {
                if (cell.current) setSelectedDay(cell.day);
              }}
              aria-label={`${cell.iso}${hasTasks ? ", has tasks due" : ""}`}
              className={`relative mx-auto w-8 h-8 rounded-full text-xs font-mono tabular-nums flex items-center justify-center transition-colors cursor-pointer ${
                isSelected
                  ? "bg-blue-500 text-white font-semibold shadow-lg shadow-blue-500/35"
                  : cell.current
                  ? "text-slate-200 hover:bg-white/[0.06]"
                  : "text-slate-600"
              }`}
            >
              {cell.day}
              {hasTasks && !isSelected && (
                <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-indigo-400" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-white/[0.06] text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>{selectedIso}</span>
          <span className="font-mono tabular-nums">
            {selectedTasks.length} due
          </span>
        </div>
        {selectedTasks.length > 0 && (
          <p className="mt-1.5 text-slate-200 truncate">
            {selectedTasks[0].title}
          </p>
        )}
      </div>
    </div>
  );
}
