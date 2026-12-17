export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      <aside className="hidden lg:block w-64 bg-white border-r border-[#E2E8F0] p-5 space-y-4">
        <div className="h-7 w-32 bg-[#E2E8F0] rounded-lg animate-pulse" />
        <div className="space-y-2 pt-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-9 bg-[#F1F5F9] rounded-lg animate-pulse" />
          ))}
        </div>
      </aside>
      <div className="flex-1 p-8 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
      </div>
    </div>
  );
}
