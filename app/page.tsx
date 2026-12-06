import { Suspense } from "react";
import CommandCenter from "@/components/CommandCenter";

function BootScreen() {
  return (
    <div className="tactical-grid flex h-dvh items-center justify-center bg-void">
      <p className="font-mono text-sm tracking-widest text-signal">
        ▸ 지휘 본부 기동 중…
      </p>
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
