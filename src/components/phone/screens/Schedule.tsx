"use client";
import { useSchedule } from "@/components/whatsapp";
import { Part, PickRow, ToggleRow } from "../form";
import { Group } from "../kit";

/** When reminders get ready, and the evening summary. Opened from WhatsApp and from Settings. Each line saves by itself. */
export function SchedulePart({ title, onClose }: { title: string; onClose: () => void }) {
  const { groups, sub } = useSchedule();
  return (
    <Part title={title} onClose={onClose}>
      <p className="mb-4 px-1 text-[15px] leading-snug text-ink-2">{sub}</p>
      {groups.map((g, n) => (
        <Group key={n} title={["Reminders", "Members", "Evening summary"][n]}>
          {g.map((i) => i.kind === "tick" ? <ToggleRow key={i.label} title={i.label} checked={i.checked} disabled={i.disabled} onChange={i.set} />
            : <PickRow key={i.label} label={i.label} value={i.value} shown={i.shown} disabled={i.disabled} onChange={i.set}>{i.options.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}</PickRow>)}
        </Group>
      ))}
    </Part>
  );
}
