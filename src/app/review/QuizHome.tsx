import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { BLOCKS, HOME_BG, inkOn, subjectCode } from "@/lib/quizColors";
import { QuizPage } from "./QuizChrome";
import { Deck, ShuffleIcon } from "./QuizIcons";
import { quizFolders } from "./quizData";

// Quiz: every subject as a little deck of cards in its colour, and a
// mixed one. No counters. Examen (top right) is the tests side.
export async function QuizHome({ userId }: { userId: string }) {
  const t = await getT();
  const folders = await quizFolders(userId);
  return (
    <QuizPage bg={HOME_BG}>
      <h1 className="-mt-1 mb-8 flex items-center gap-3 text-[40px] font-black tracking-tight">
        Quiz
        <svg width="44" height="44" viewBox="0 0 48 48" className="-rotate-[8deg]" aria-hidden>
          <rect x="6" y="8" width="22" height="30" rx="4" fill="#ff8a3d" transform="rotate(-12 17 23)" />
          <rect x="18" y="8" width="22" height="30" rx="4" fill="#ffd23f" transform="rotate(8 29 23)" />
          <text x="29" y="29" fontSize="16" fontWeight="900" textAnchor="middle" fill="#3b82f6" transform="rotate(8 29 23)">?</text>
        </svg>
      </h1>
      {folders.length === 0 ? (
        <p className="max-w-md text-lg font-semibold text-white/85">{t("Escribe tus apuntes en una asignatura y te haremos un quiz con ellos.")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:gap-x-12">
          {folders.map((f, i) => {
            const front = BLOCKS[(i + 1) % BLOCKS.length] === f.color ? BLOCKS[(i + 2) % BLOCKS.length] : BLOCKS[(i + 1) % BLOCKS.length];
            const code = subjectCode(f.title);
            return (
              <Link key={f.id} href={`/review/s/${f.id}`} className="group flex flex-col items-start gap-3">
                <span className="origin-top-left scale-90 sm:scale-110">
                  <Deck back={f.color === HOME_BG ? "#ff6b57" : f.color} front={front} label={<b className="font-black" style={{ color: inkOn(front) }}>{code}</b>} />
                </span>
                <b className="text-lg leading-tight font-black sm:mt-3">{f.title}</b>
              </Link>
            );
          })}
          <Link href="/review/start?practice=1&back=/review" className="group flex flex-col items-start gap-3">
            <span className="origin-top-left scale-90 sm:scale-110">
              <Deck back="#ff4fa3" front="#fff" label={<span className="grid w-full place-items-center pb-8"><ShuffleIcon /></span>} />
            </span>
            <span className="sm:mt-3">
              <b className="block text-lg leading-tight font-black">{t("Mezcla")}</b>
              <span className="text-[13px] font-semibold text-white/80">{t("de todo un poco")}</span>
            </span>
          </Link>
        </div>
      )}
    </QuizPage>
  );
}
