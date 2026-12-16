export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-6 py-20">
      <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7250B5]">What Next?</p>
      <h1 className="display mt-5 text-[52px]">Privacy policy</h1>
      <div className="mt-8 space-y-5 leading-8 text-[#625A68]">
        <p>What Next is designed for thoughtful discovery without unnecessary data collection. Anonymous discovery should not require an account.</p>
        <p>When account features are used, only information needed to save and manage the user journey should be stored.</p>
        <p>Users should be able to export or delete their personal data. The MVP currently provides no live storage-backed account flow.</p>
      </div>
    </main>
  );
}
