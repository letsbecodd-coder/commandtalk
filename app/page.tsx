import { Suspense } from "react";
import CommandCenter from "@/components/CommandCenter";

function BootScreen() {
  return (
    <div className="soft-bg flex h-dvh items-center justify-center bg-void">
      <p className="animate-pulse text-sm font-bold text-signal">💬 지휘 본부 여는 중…</p>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<BootScreen />}>
      <CommandCenter />
    </Suspense>
  );
}
