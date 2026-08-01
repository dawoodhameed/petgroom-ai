import { rootLogger } from "@petgroom/shared";

const log = rootLogger.child({ script: "createVapiAssistant" });

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name} — set it in .env before running this script`);
  }
  return value;
}

/**
 * One-off admin action, not part of the runtime app: creates the Vapi assistant used to
 * place booking-confirmation calls (see trigger/outbound-call.workflow.ts) and prints its
 * id. Run once per environment, then set the printed id as SEED_TENANT_VAPI_ASSISTANT_ID
 * in .env and re-run `pnpm seed` so it gets encrypted onto the seed tenant.
 *
 * Deliberately does not touch the tenant's phone number's own default (inbound) assistant
 * — outbound calls specify assistantId explicitly per call (see startOutboundCallTool),
 * so this is safe to run against a phone number that already serves unrelated inbound traffic.
 */
async function main(): Promise<void> {
  const apiKey = requireEnv("SEED_TENANT_VAPI_API_KEY");
  const publicBaseUrl = requireEnv("PUBLIC_API_BASE_URL");
  const webhookSecret = requireEnv("VAPI_WEBHOOK_SECRET");

  const res = await fetch("https://api.vapi.ai/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      name: "Pawsome Booking Confirmation",
      firstMessage:
        "Hi {{customerName}}, this is {{businessName}} calling to confirm your {{serviceName}} appointment " +
        "on {{requestedDate}} at {{requestedTime}}. Does that still work for you?",
      model: {
        provider: "openai",
        model: "gpt-4o-mini",
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content:
              "You are a friendly scheduling assistant for {{businessName}}, a mobile pet grooming service. " +
              "You are calling {{customerName}} to confirm their upcoming appointment. Keep the call short and " +
              "polite. Ask clearly whether the appointment time still works for them. As soon as they give a " +
              "clear yes or no, call the confirm_booking function with confirmed=true or confirmed=false, say a " +
              "brief goodbye, then end the call. Do not discuss anything other than confirming this appointment.",
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "confirm_booking",
              description: "Call this once the customer has clearly said yes or no to keeping their appointment.",
              parameters: {
                type: "object",
                properties: {
                  confirmed: {
                    type: "boolean",
                    description: "true if the customer confirmed the appointment, false if they declined",
                  },
                },
                required: ["confirmed"],
              },
            },
          },
        ],
      },
      voice: { provider: "vapi", voiceId: "Elliot" },
      transcriber: { provider: "deepgram", model: "nova-2", language: "en" },
      server: { url: `${publicBaseUrl}/webhooks/vapi`, secret: webhookSecret },
      serverMessages: ["tool-calls", "end-of-call-report"],
      endCallFunctionEnabled: true,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Vapi assistant creation failed: HTTP ${res.status} ${body}`);
  }

  const assistant = (await res.json()) as { id: string };
  log.info(
    { assistantId: assistant.id },
    "Created Vapi assistant — set SEED_TENANT_VAPI_ASSISTANT_ID in .env to this value, then re-run pnpm seed",
  );
}

main().catch((err) => {
  log.error({ err }, "createVapiAssistant script failed");
  process.exitCode = 1;
});
