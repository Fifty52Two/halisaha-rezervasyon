import SoccerBall from "@/components/SoccerBall";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <SoccerBall size={44} />
          <div>
            <p className="font-display text-3xl font-semibold leading-none">GTU Halısaha</p>
            <p className="text-sm text-chalk-2">Saha rezervasyonu</p>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-glass p-6 backdrop-blur-md">{children}</div>
      </div>
    </main>
  );
}
