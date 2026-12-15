import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { getPasskeyStatus, registerPasskey } from "../api/passkeys";
import { PasskeyPanel } from "./PasskeyPanel";

vi.mock('../api/passkeys',()=>({getPasskeyStatus:vi.fn(),registerPasskey:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});

test('el perfil no ofrece registrar firmas mientras recibos está pendiente',async()=>{
  vi.mocked(getPasskeyStatus).mockResolvedValue({released:false,enabled:false,schema_ready:false,
    ready:false,registered:false,origin:'',rp_id:''});
  const {container} = render(<QueryClientProvider client={new QueryClient()}><PasskeyPanel/></QueryClientProvider>);
  await waitFor(()=>{expect(container).toBeEmptyDOMElement();});
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(registerPasskey).not.toHaveBeenCalled();
});
