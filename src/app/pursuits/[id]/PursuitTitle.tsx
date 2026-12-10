"use client";

import { useT } from "@/app/LangProvider";
import { useState, useTransition } from "react";
import { renamePursuit } from "./actions";

// Click to rename.
export function PursuitTitle({
  pursuitId,
  title,
  className = "text-2xl font-semibold",
}: {
  pursuitId: string;
  title: string;
  className?: string;
}) {
  const t = useT();
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [isPending, startTransition] = useTransition();

  function startEditing() {
    setValue(title);
    setIsEditing(true);
  }

  function cancel() {
    setValue(title);
    setIsEditing(false);
  }

  function save() {
    const trimmed = value.trim();
    if (!trimmed || trimmed === title) {
      cancel();
      return;
    }
    startTransition(async () => {
      await renamePursuit(pursuitId, trimmed);
      setIsEditing(false);
    });
  }

  if (!isEditing) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className={`text-left hover:underline ${className}`}
      >
        {title}
      </button>
    );
  }

  return (
    // Takes the title's place (flex-1), so the buttons beside it stay put.
    <div className="flex min-w-[10rem] flex-1 items-center gap-2">
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") cancel();
        }}
        autoFocus
        disabled={isPending}
        className="min-w-0 flex-1 rounded-md border border-border-subtle bg-white px-2 py-0.5 text-[1.75rem] leading-tight font-bold tracking-tight outline-none disabled:opacity-50 sm:text-[2.1rem]"
      />
      <button
        type="button"
        onClick={save}
        disabled={isPending}
        className="text-xs font-semibold text-accent disabled:opacity-50"
      >
        {t("Guardar")}
      </button>
      <button
        type="button"
        onClick={cancel}
        disabled={isPending}
        className="text-xs text-ink-faint hover:text-ink"
      >
        {t("Cancelar")}
      </button>
    </div>
  );
}
