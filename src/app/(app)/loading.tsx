export default function AppLoading() {
  return (
    <div className="animate-pulse space-y-6 py-2" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <div className="h-9 w-44 rounded-[8px] bg-white/60" />
        <div className="h-4 w-72 max-w-full rounded bg-white/45" />
      </div>
      <div className="h-[min(60vh,560px)] rounded-[12px] border border-line bg-white/40" />
    </div>
  );
}
