import { z } from "zod";
import { request } from "./rrhh";

const statusSchema = z.object({ released: z.boolean().optional(), enabled: z.boolean(), schema_ready: z.boolean(), ready: z.boolean(),
  registered: z.boolean(), origin: z.string(), rp_id: z.string(), mode: z.enum(["name", "passkey"]).optional() });

export async function confirmReceiptName(id: number, fullName: string, consent: boolean, responseValue: string, observation: string) {
  const response = await request(`/api/v1/documents/receipts/${String(id)}/confirm-name`, {method: "POST", body: JSON.stringify({full_name: fullName, consent, response: responseValue, observation})});
  if (!response.ok) throw new Error("No se pudo confirmar. Verificá tu nombre completo, consentimiento y observación; recargá si el recibo ya fue confirmado.");
}
export type PasskeyStatus = z.infer<typeof statusSchema>;
const envelope = z.object({ challenge_id: z.string(), publicKey: z.unknown() });
const descriptor = z.object({ type: z.literal("public-key"), id: z.string(),
  transports: z.array(z.enum(["ble", "hybrid", "internal", "nfc", "usb"])).optional() });
const selection = z.object({ authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional(),
  residentKey: z.enum(["discouraged", "preferred", "required"]).optional(), requireResidentKey: z.boolean().optional(),
  userVerification: z.enum(["discouraged", "preferred", "required"]).optional() });
const registration = z.object({ challenge: z.string(), rp: z.object({ id: z.string().optional(), name: z.string() }),
  user: z.object({ id: z.string(), name: z.string(), displayName: z.string() }),
  pubKeyCredParams: z.array(z.object({ type: z.literal("public-key"), alg: z.number() })),
  timeout: z.number().optional(), authenticatorSelection: selection.optional(), excludeCredentials: z.array(descriptor).optional(),
  attestation: z.enum(["direct", "enterprise", "indirect", "none"]).optional() });
const authentication = z.object({ challenge: z.string(), rpId: z.string().optional(), timeout: z.number().optional(),
  allowCredentials: z.array(descriptor).optional(), userVerification: z.enum(["discouraged", "preferred", "required"]).optional() });

export function decodeBase64url(value: string): ArrayBuffer {
  const encoded = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0)).buffer;
}
function encode(value: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function registrationOptions(raw: unknown): PublicKeyCredentialCreationOptions {
  const value = registration.parse(raw);
  return { challenge: decodeBase64url(value.challenge), rp: { name: value.rp.name, id: value.rp.id ?? window.location.hostname },
    user: { ...value.user, id: decodeBase64url(value.user.id) }, pubKeyCredParams: value.pubKeyCredParams,
    timeout: value.timeout ?? 60000, attestation: value.attestation ?? "none",
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required",
      residentKey: value.authenticatorSelection?.residentKey ?? "discouraged" },
    excludeCredentials: (value.excludeCredentials ?? []).map(item => ({ type: item.type, id: decodeBase64url(item.id),
      ...(item.transports ? { transports: item.transports } : {}) })) };
}
export function authenticationOptions(raw: unknown): PublicKeyCredentialRequestOptions {
  const value = authentication.parse(raw);
  return { challenge: decodeBase64url(value.challenge), rpId: value.rpId ?? window.location.hostname,
    timeout: value.timeout ?? 60000, userVerification: "required",
    allowCredentials: (value.allowCredentials ?? []).map(item => ({ type: item.type, id: decodeBase64url(item.id),
      ...(item.transports ? { transports: item.transports } : {}) })) };
}

function serialize(credential: Credential | null) {
  if (!(credential instanceof PublicKeyCredential)) throw new Error("No se recibió una credencial del dispositivo.");
  const response = credential.response;
  const common = { id: credential.id, rawId: encode(credential.rawId), type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment, clientExtensionResults: credential.getClientExtensionResults() };
  if (response instanceof AuthenticatorAttestationResponse) return { ...common, response: {
    clientDataJSON: encode(response.clientDataJSON), attestationObject: encode(response.attestationObject),
    transports: typeof response.getTransports === "function" ? response.getTransports() : [],
  } };
  if (response instanceof AuthenticatorAssertionResponse) return { ...common, response: {
    clientDataJSON: encode(response.clientDataJSON), authenticatorData: encode(response.authenticatorData),
    signature: encode(response.signature), userHandle: response.userHandle ? encode(response.userHandle) : null,
  } };
  throw new Error("El dispositivo no devolvió una respuesta compatible.");
}

async function checked(path: string, payload: unknown) {
  const response = await request(path, { method: "POST", body: JSON.stringify(payload) });
  const value: unknown = await response.json();
  if (!response.ok) {
    const error = z.object({ detail: z.string() }).safeParse(value);
    throw new Error(error.success ? error.data.detail : "No se pudo verificar el dispositivo.");
  }
  return value;
}
export async function getPasskeyStatus(): Promise<PasskeyStatus> {
  const response = await request("/api/v1/documents/passkeys/status");
  if (!response.ok) throw new Error("No fue posible consultar la configuración de firma.");
  return statusSchema.parse(await response.json());
}
function supported() {
  const api: unknown = Reflect.get(window, "PublicKeyCredential");
  const container: unknown = Reflect.get(navigator, "credentials");
  if (!window.isSecureContext || typeof api !== "function" || typeof container !== "object" || container === null) {
    throw new Error("Necesitás un navegador compatible y HTTPS válido (o localhost para pruebas en esta computadora).");
  }
}
function translate(error: unknown): never {
  if (error instanceof DOMException && ["AbortError", "NotAllowedError"].includes(error.name)) {
    throw new Error("La verificación se canceló o venció. No se registró una firma.");
  }
  if (error instanceof Error) throw error;
  throw new Error("No fue posible verificar el dispositivo.");
}
export async function registerPasskey(password: string): Promise<void> {
  supported();
  try {
    const options = envelope.parse(await checked("/api/v1/documents/passkeys/options", { purpose: "register", password }));
    const credential = await navigator.credentials.create({ publicKey: registrationOptions(options.publicKey) });
    await checked("/api/v1/documents/passkeys/verify", { purpose: "register", challenge_id: options.challenge_id, credential: serialize(credential) });
  } catch (error) { translate(error); }
}
export async function signReceipt(id: number, answer: "Conforme" | "Disconforme", observation: string): Promise<void> {
  supported();
  try {
    const base = "/api/v1/documents/receipts/" + String(id) + "/passkeys/";
    const options = envelope.parse(await checked(base + "options", { purpose: "sign", respuesta: answer, observacion: observation }));
    const credential = await navigator.credentials.get({ publicKey: authenticationOptions(options.publicKey) });
    await checked(base + "verify", { purpose: "sign", challenge_id: options.challenge_id, credential: serialize(credential) });
  } catch (error) { translate(error); }
}
