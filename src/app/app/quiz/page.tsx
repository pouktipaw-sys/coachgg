import { EmptyState, PageHeader } from "@/components/ui";
import { QuizGame } from "@/components/QuizGame";
import { requirePageUser } from "@/server/auth/page";
import { newQuiz, quizStats } from "@/server/quiz";

export const metadata = { title: "Quiz" };
export const dynamic = "force-dynamic";

export default async function QuizPage() {
  const user = await requirePageUser();
  const [quiz, stats] = await Promise.all([newQuiz().catch(() => null), quizStats(user.id)]);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Explorer" title="Quiz" subtitle="Champions, régions, sorts, dernier patch : teste ta connaissance du jeu. Questions générées à partir des données officielles, renouvelées à chaque partie." />
      {quiz?.questions.length ? <QuizGame initial={quiz.questions} initialStats={stats} /> : <EmptyState icon="book" title="Quiz indisponible" text="Les données du jeu n'ont pas pu être chargées. Réessaie dans un moment." />}
    </div>
  );
}
