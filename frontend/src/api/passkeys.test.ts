import { afterEach, expect, test, vi } from "vitest";
import { request } from "./rrhh";
import { authenticationOptions, decodeBase64url, registrationOptions, signReceipt } from "./passkeys";

vi.mock("./rrhh", () => ({ request: vi.fn() }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

test("convierte base64url a los buffers que necesita WebAuthn", () => {
  expect([...new Uint8Array(decodeBase64url("AQID_w"))]).toEqual([1, 2, 3, 255]);
  const value = authenticationOptions({ challenge: "AQID", rpId: "localhost", userVerification: "discouraged",
    allowCredentials: [{ id: "BAUG", type: "public-key" }] });
  expect([...new Uint8Array(value.challenge as ArrayBuffer)]).toEqual([1, 2, 3]);
  expect(value.userVerification).toBe("required");
  expect([...new Uint8Array(value.allowCredentials?.[0]?.id as ArrayBuffer)]).toEqual([4, 5, 6]);
});

test("el registro solicita autenticador del dispositivo y verificación obligatoria", () => {
  const value = registrationOptions({ challenge: "AQID", rp: { name: "Prueba", id: "localhost" },
    user: { id: "BAUG", name: "persona", displayName: "Persona" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] });
  expect(value.authenticatorSelection?.authenticatorAttachment).toBe("platform");
  expect(value.authenticatorSelection?.userVerification).toBe("required");
});

test("sin contexto seguro no realiza solicitudes ni inventa una firma", async () => {
  vi.stubGlobal("isSecureContext", false);
  await expect(signReceipt(1, "Conforme", "")).rejects.toThrow(/HTTPS válido/);
  expect(request).not.toHaveBeenCalled();
});

test("la firma envía la credencial obtenida del dispositivo al verificador del servidor", async () => {
  class FakeAssertion {
    clientDataJSON = new Uint8Array([1]).buffer;
    authenticatorData = new Uint8Array([2]).buffer;
    signature = new Uint8Array([3]).buffer;
    userHandle = null;
  }
  class FakeCredential {
    id = "BAUG"; rawId = new Uint8Array([4, 5, 6]).buffer; type = "public-key";
    authenticatorAttachment = "platform"; response = new FakeAssertion();
    getClientExtensionResults() { return {}; }
  }
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("PublicKeyCredential", FakeCredential);
  vi.stubGlobal("AuthenticatorAssertionResponse", FakeAssertion);
  vi.stubGlobal("AuthenticatorAttestationResponse", class { synthetic = true; });
  const get = vi.fn().mockResolvedValue(new FakeCredential());
  vi.stubGlobal("navigator", { credentials: { get } });
  vi.mocked(request).mockResolvedValueOnce(new Response(JSON.stringify({ challenge_id: "challenge", publicKey: {
    challenge: "AQID", rpId: "localhost", allowCredentials: [{ id: "BAUG", type: "public-key" }], userVerification: "required" } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));
  await signReceipt(7, "Disconforme", "Observación sintética");
  expect(get).toHaveBeenCalledOnce();
  const verify = vi.mocked(request).mock.calls[1];
  expect(verify?.[0]).toBe("/api/v1/documents/receipts/7/passkeys/verify");
  const body = verify?.[1]?.body;
  if (typeof body !== "string") throw new Error("Missing verification JSON");
  expect(JSON.parse(body)).toMatchObject({ purpose: "sign", challenge_id: "challenge",
    credential: { id: "BAUG", rawId: "BAUG", response: { clientDataJSON: "AQ", authenticatorData: "Ag", signature: "Aw" } } });
});
