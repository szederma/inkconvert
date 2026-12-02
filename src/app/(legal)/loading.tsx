export default function LegalLoading() {
  return (
    <div className="animate-pulse space-y-6 py-2" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <div className="h-9 w-52 rounded-[8px] bg-white/60" />
        <div className="h-4 w-80 max-w-full rounded bg-white/45" />
      </div>
      <div className="space-y-3">
        <div className="h-4 w-full rounded bg-white/40" />
        <div className="h-4 w-[92%] rounded bg-white/40" />
        <div className="h-4 w-[88%] rounded bg-white/40" />
        <div className="h-4 w-[95%] rounded bg-white/40" />
        <div className="h-4 w-[70%] rounded bg-white/40" />
      </div>
    </div>
  );
}
