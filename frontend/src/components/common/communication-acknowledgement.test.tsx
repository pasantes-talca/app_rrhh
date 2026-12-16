import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { confirmAcknowledgement, getAcknowledgement } from '../../api/workflows';
import { CommunicationAcknowledgement } from './communication-acknowledgement';

vi.mock('../../api/workflows',()=>({getAcknowledgement:vi.fn(),confirmAcknowledgement:vi.fn(),getReaders:vi.fn()}));
const initial={version_hash:'a'.repeat(64),confirmed:false,confirmed_at:null,notice:'Acuse declarado'};
beforeEach(()=>{vi.clearAllMocks();vi.mocked(getAcknowledgement).mockResolvedValue(initial);});
afterEach(cleanup);
function show(){
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><CommunicationAcknowledgement kind="noticia" id={1}/></QueryClientProvider>);
  return client;
}

test('abrir la comunicación no confirma lectura y requiere una acción explícita',async()=>{
  vi.mocked(confirmAcknowledgement).mockResolvedValue({...initial,confirmed:true,confirmed_at:'2026-12-15T12:00:00Z'});
  show();
  await waitFor(()=>{expect(screen.getByRole('checkbox')).toBeEnabled();});
  const button=screen.getByRole('button',{name:'Confirmar lectura'});
  expect(button).toBeDisabled();
  expect(confirmAcknowledgement).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(button);
  await waitFor(()=>{expect(confirmAcknowledgement).toHaveBeenCalledWith('noticia',1,initial.version_hash);});
});

test('un texto actualizado exige volver a marcar la confirmación',async()=>{
  const client=show();
  await waitFor(()=>{expect(screen.getByRole('checkbox')).toBeEnabled();});
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByRole('button',{name:'Confirmar lectura'})).toBeEnabled();
  client.setQueryData(['communication-ack','noticia',1],{...initial,version_hash:'b'.repeat(64)});
  await waitFor(()=>{expect(screen.getByRole('checkbox')).not.toBeChecked();});
  expect(screen.getByRole('button',{name:'Confirmar lectura'})).toBeDisabled();
});

test('un acuse existente se muestra sin reenviar confirmaciones',async()=>{
  vi.mocked(getAcknowledgement).mockResolvedValue({...initial,confirmed:true,confirmed_at:'2026-12-15T12:00:00Z'});
  show();
  expect(await screen.findByRole('status')).toHaveTextContent('Confirmaste la lectura de esta versión');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(confirmAcknowledgement).not.toHaveBeenCalled();
});
