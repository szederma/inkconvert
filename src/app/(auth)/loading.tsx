export default function AuthLoading() {
  return (
    <div
      className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col justify-center space-y-6 px-4 py-12 animate-pulse"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="space-y-2">
        <div className="h-8 w-40 rounded-[8px] bg-white/60" />
        <div className="h-4 w-56 max-w-full rounded bg-white/45" />
      </div>
      <div className="space-y-3 rounded-[12px] border border-line bg-white/40 p-6">
        <div className="h-10 w-full rounded-[8px] bg-white/55" />
        <div className="h-10 w-full rounded-[8px] bg-white/55" />
        <div className="mt-2 h-11 w-full rounded-[8px] bg-white/65" />
      </div>
    </div>
  );
}
