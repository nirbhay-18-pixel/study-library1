import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpcSpy: vi.fn(async () => ({ data: null, error: null })),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: mocks.rpcSpy,
  },
}));

import { registerActiveCampusTicket, releaseAllActiveCampusTickets } from '../campus/rooms';

beforeEach(() => {
  mocks.rpcSpy.mockClear();
});

it('releases registered campus room leases and calls campus_leave_all before logout', async () => {
  const secret = (
    await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])
  ).privateKey;

  const ticket = {
    id: 'a0000000-0000-4000-8000-000000000003',
    lease: '00000000-0000-4000-8000-000000000123',
    key: 'x'.repeat(87) + '=',
    secret,
  };
  const unregister = registerActiveCampusTicket(ticket);

  await releaseAllActiveCampusTickets();
  expect(mocks.rpcSpy).toHaveBeenCalledWith('campus_leave', {
    p_room: ticket.id,
    p_lease: ticket.lease,
  });
  expect(mocks.rpcSpy).toHaveBeenCalledWith('campus_leave_all');

  mocks.rpcSpy.mockClear();
  await releaseAllActiveCampusTickets();
  // Active ticket set was drained, so only campus_leave_all runs on an empty second call.
  expect(mocks.rpcSpy).toHaveBeenCalledTimes(1);
  expect(mocks.rpcSpy).toHaveBeenCalledWith('campus_leave_all');

  unregister();
});
