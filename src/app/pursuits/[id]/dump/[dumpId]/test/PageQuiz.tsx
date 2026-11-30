"use client";

import { useRef } from "react";
import { ConceptQuiz } from "../../../learn/[mapId]/ConceptQuiz";
import { makePageQuiz } from "../../../actions";

export function PageQuiz({ pursuitId, dumpId }: { pursuitId: string; dumpId: string }) {
  const start = useRef<HTMLButtonElement>(null);
  return <ConceptQuiz conceptId={dumpId} startRef={start} auto onStatus={() => {}} onDontKnow={() => {}} load={() => makePageQuiz(pursuitId, dumpId)} />;
}
