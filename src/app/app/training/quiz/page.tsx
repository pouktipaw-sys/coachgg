import { PageHeader } from "@/components/ui";
import { VideoQuiz } from "@/components/training/VideoQuiz";

export const metadata = { title: "Quiz vidéo" };

export default function VideoQuizPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader eyebrow="Entraînement" title="Quiz vidéo" subtitle="Tes propres moments, mis en pause à l'instant de la décision. À toi de choisir." />
      <VideoQuiz />
    </div>
  );
}
