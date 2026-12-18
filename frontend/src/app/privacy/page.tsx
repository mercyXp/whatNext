export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-6 py-20">
      <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7250B5]">What Next?</p>
      <h1 className="display mt-5 text-[52px]">Privacy policy</h1>
      <div className="mt-8 space-y-5 leading-8 text-[#625A68]">
        <p>What Next is designed for thoughtful discovery without an account. An anonymous session token is kept in your browser so you can return to the same conversation. The server stores a hash of that token, not the token itself.</p>
        <p>Reflections, possibilities, comparisons, pathways, and any correction you save are stored for that session. If the server has an OpenAI key, conversation text is sent to OpenAI to word the next mentor turn. Without a key, the on-device mentor answers on the server you are running and does not call a hosted model.</p>
        <p>Speech input prefers the browser’s Web Speech API. That audio is handled by the browser’s speech service, which may be the browser vendor’s, and is not uploaded to What Next. If the browser cannot listen, a short recording can be sent to ElevenLabs or OpenAI for transcription and is then discarded. Spoken replies use the device’s speech synthesis. Do not use voice mode for secrets you would not want a browser speech service to process.</p>
        <p>What Next is not a medical, crisis, or emergency service. If you share that you may be in danger, the mentor points you toward local emergency help and a public directory of support, and does not turn that message into a career exercise.</p>
      </div>
    </main>
  );
}
