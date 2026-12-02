import { Suspense } from "react";
import { StudentFile } from "./StudentFile";

export default function Page() {
  return (
    <Suspense>
      <StudentFile />
    </Suspense>
  );
}
