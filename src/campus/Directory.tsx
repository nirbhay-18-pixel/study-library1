import { useEffect, useRef, useState, type ReactNode } from 'react';
import { invite, rpc, type Room, type Info } from './rooms';

function isInviteExpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  const ms = Date.parse(expiresAt);
  return Number.isFinite(ms) && ms <= Date.now();
}

export function Panel({
  title,
  close,
  closeLabel = 'Close',
  children,
}: {
  title: string;
  close: () => void;
  closeLabel?: string;
  children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    el.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <div className="campus-shade">
      <div
        ref={el}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
          if (e.key === 'Tab') {
            const controls = e.currentTarget.querySelectorAll<HTMLElement>(
              'button:enabled,input:enabled,select:enabled',
            );
            const first = controls[0],
              last = controls[controls.length - 1];
            if (
              e.shiftKey &&
              (document.activeElement === first || document.activeElement === e.currentTarget)
            ) {
              e.preventDefault();
              last?.focus();
            }
            if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="campus-panel"
      >
        <header>
          <h2>{title}</h2>
          <button onClick={close}>{closeLabel}</button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function RoomInfo({
  room,
  userId,
  onUpdate,
  close,
}: {
  room: Room;
  userId?: string;
  onUpdate?: (next: Room) => void;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isOwner = Boolean(userId && room.owner_id === userId);
  const inviteExpired = isInviteExpired(room.code_expires_at);

  async function rotateInvite(hours: number) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const nextInfo = await rpc<Info>('rotate_invite', {
        p_room: room.id,
        p_ttl_hours: hours,
      });
      onUpdate?.({ ...room, ...nextInfo });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function kickMember(memberId: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const nextRoom = await rpc<Room>('kick', {
        p_room: room.id,
        p_target: memberId,
      });
      onUpdate?.(nextRoom);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={room.name} close={() => !busy && close()}>
      {error && <p role="alert">{error}</p>}
      <p>
        {room.visibility} · {room.kind} · {room.width} × {room.length} m
      </p>
      <p>Owner · {room.owner}</p>
      <p>
        Members · {room.occupancy} / {room.capacity}
      </p>
      {room.roster.length > 0 && (
        <section aria-label="Active room members" style={{ margin: '10px 0' }}>
          <small style={{ marginBottom: 6 }}>
            <b>Present right now</b>
          </small>
          {room.roster.map((m) => (
            <article key={m.id} style={{ padding: '8px 10px', marginBottom: 6 }}>
              <div>
                <b>
                  {m.name || (m.id === userId ? 'You' : 'Student')}
                  {m.id === userId ? ' (You)' : ''}
                </b>
                <small>
                  {m.is_owner ? 'Owner' : 'Member'} · {m.seat ? 'Seated' : 'Active'}
                </small>
              </div>
              {isOwner && m.id !== userId && (
                <button disabled={busy} onClick={() => void kickMember(m.id)}>
                  Remove
                </button>
              )}
            </article>
          ))}
        </section>
      )}
      {room.code && (
        <>
          <label>
            Room code
            <input readOnly value={room.code} onFocus={(e) => e.target.select()} />
          </label>
          <label>
            Invitation link
            <input readOnly value={invite(room.code)} onFocus={(e) => e.target.select()} />
          </label>
          <small>
            {inviteExpired
              ? 'This invitation has expired or been revoked. Generate a new code to invite others.'
              : room.code_expires_at
                ? 'Active until ' +
                  new Date(room.code_expires_at).toLocaleString() +
                  '. Anyone signed in with this link can join.'
                : 'Anyone signed in with this link can join. Share it privately.'}
          </small>
          {isOwner && room.visibility === 'private' && (
            <nav style={{ marginTop: 10 }}>
              <button disabled={busy} onClick={() => void rotateInvite(168)}>
                New invite (7d)
              </button>
              <button disabled={busy || inviteExpired} onClick={() => void rotateInvite(0)}>
                Expire invite
              </button>
            </nav>
          )}
        </>
      )}
    </Panel>
  );
}

export function Directory({
  join,
  close,
  initial,
  guest,
  library,
  preview,
}: {
  join: (id: string | null, code?: string) => Promise<void>;
  close: () => void;
  initial: string;
  guest: boolean;
  library: () => void;
  preview: () => void;
}) {
  const [list, setList] = useState<Info[]>([]);
  const [tab, select] = useState(initial ? 3 : 0);
  const [error, fail] = useState('');
  const [busy, set] = useState(false);

  async function reloadDirectory() {
    if (guest) return;
    const rows = await rpc<Info[]>('directory');
    setList(rows);
  }

  useEffect(() => {
    if (guest) return;
    let live = true;
    function read() {
      rpc<Info[]>('directory')
        .then((rows) => {
          if (live) setList(rows);
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    }
    read();
    const timer = globalThis.setInterval(read, 15000);
    return () => {
      live = false;
      globalThis.clearInterval(timer);
    };
  }, [guest]);

  async function submit(action: () => Promise<void>) {
    if (busy) return;
    set(true);
    fail('');
    try {
      await action();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }

  return (
    <Panel
      title="Rooms"
      close={() => {
        if (!busy) close();
      }}
    >
      <nav>
        {['Browse public rooms', 'My private rooms', 'Create room', 'Join using code'].map((v, i) => (
          <button disabled={busy} key={v} aria-pressed={i === tab} onClick={() => select(i)}>
            {v}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {guest && <p>Sign in from Account to share rooms or use invitations.</p>}
      {tab === 0 && (
        <>
          <article>
            <div>
              <b>Study Library</b>
              <small>StudyHub · Original desk system</small>
            </div>
            <button disabled={busy} onClick={library}>
              Enter
            </button>
          </article>
          {list
            .filter((r) => r.visibility === 'public')
            .map((r) => (
              <article key={r.id}>
                <div>
                  <b>{r.name}</b>
                  <small>
                    {r.kind} · {r.owner} · {r.occupancy}/{r.capacity}
                  </small>
                </div>
                <button disabled={busy} onClick={() => void submit(() => join(r.id))}>
                  Join
                </button>
              </article>
            ))}
          <article>
            <div>
              <b>Relax Room</b>
              <small>Local preview · Solo</small>
            </div>
            <button disabled={busy} onClick={preview}>
              Preview
            </button>
          </article>
        </>
      )}
      {tab === 1 &&
        list
          .filter((r) => r.visibility === 'private')
          .map((r) => {
            const expired = isInviteExpired(r.code_expires_at);
            return (
              <article key={r.id}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <b>{r.name}</b>
                  <small>
                    {r.kind} · {r.owner} · {r.occupancy}/{r.capacity}
                    {expired ? ' · Invite expired' : ''}
                  </small>
                  {r.code && (
                    <label>
                      Invite link
                      <input readOnly onFocus={(e) => e.target.select()} value={invite(r.code)} />
                    </label>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button disabled={busy} onClick={() => void submit(() => join(r.id))}>
                    Join
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void submit(async () => {
                        await rpc('rotate_invite', { p_room: r.id, p_ttl_hours: 168 });
                        await reloadDirectory();
                      })
                    }
                  >
                    New link
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.confirm && !window.confirm(`Delete private room "${r.name}"?`)) {
                        return;
                      }
                      void submit(async () => {
                        await rpc('delete', { p_room: r.id });
                        await reloadDirectory();
                      });
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
      {!guest && tab === 1 && !list.some((r) => r.visibility === 'private') && (
        <p>Your private rooms will appear here.</p>
      )}
      {!guest && tab >= 2 && (
        <form
          key={tab}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void submit(async () => {
              if (tab === 3) {
                const rawCode = String(data.get('code') || '')
                  .split('#room=')
                  .pop()
                  ?.trim();
                await join(null, rawCode);
              } else {
                const id = await rpc<string>('create', {
                  p_kind: data.get('kind'),
                  p_name: data.get('name'),
                });
                select(1);
                await reloadDirectory();
                await join(id);
              }
            });
          }}
        >
          {tab === 2 ? (
            <>
              <label>
                Private room name
                <input name="name" maxLength={50} required />
              </label>
              <label>
                Room type
                <select name="kind">
                  <option value="study">Study</option>
                  <option value="relax">Relax</option>
                </select>
              </label>
            </>
          ) : (
            <label>
              Invitation code or link
              <input name="code" defaultValue={initial} required />
            </label>
          )}
          <button className="primary" disabled={busy}>
            {tab === 2 ? 'Create private room' : 'Join room'}
          </button>
        </form>
      )}
    </Panel>
  );
}
