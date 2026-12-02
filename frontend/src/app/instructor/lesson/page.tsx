import { Suspense } from "react";
import { LessonRun } from "./LessonRun";

export default function Page() {
  return (
    <Suspense>
      <LessonRun />
    </Suspense>
  );
}
