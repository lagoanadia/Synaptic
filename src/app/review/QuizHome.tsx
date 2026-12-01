import { prisma } from "@/lib/prisma";
import { getT } from "@/lib/i18n/server";
import { BLOCKS, HOME_BG, inkOn, subjectCode } from "@/lib/quizColors";
import { QuizDecks } from "./QuizDecks";
import { QuizPage } from "./QuizChrome";
import { quizFolders } from "./quizData";

// Quiz: every subject as a little deck of cards in its colour, and a
// mixed one. No counters. Examen (top right) is the tests side.
export async function QuizHome({ userId }: { userId: string }) {
  const t = await getT();
  const [folders, user] = await Promise.all([quizFolders(userId), prisma.user.findUnique({ where: { id: userId }, select: { quizHidden: true } })]);
  const hidden = new Set(user?.quizHidden ?? []);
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
        <QuizDecks
          decks={folders.map((f, i) => {
            const front = BLOCKS[(i + 1) % BLOCKS.length] === f.color ? BLOCKS[(i + 2) % BLOCKS.length] : BLOCKS[(i + 1) % BLOCKS.length];
            return { id: f.id, title: f.title, code: subjectCode(f.title), back: f.color, front, ink: inkOn(front), hidden: hidden.has(f.id) };
          })}
        />
      )}
    </QuizPage>
  );
}
