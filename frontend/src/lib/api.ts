const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function startDiscovery() {
  const response = await fetch(`${API_URL}/api/v1/discovery/start`, {
    method: "POST",
  });
  if (!response.ok) throw new Error("Could not start discovery");
  return response.json();
}

export async function sendDiscoveryMessage(sessionId: string, message: string) {
  const response = await fetch(`${API_URL}/api/v1/discovery/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId, message }),
  });
  if (!response.ok) throw new Error("Could not send discovery message");
  return response.json();
}
