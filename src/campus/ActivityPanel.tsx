import { useEffect, useState } from 'react';
import { Panel } from './Directory';
import { positionAt, type Pose } from './activities';
import { SeatPicker } from './SeatPicker';
import type { SeatChoice, SeatSlot } from './seating';
import {
  DRINK_OPTIONS,
  FOOD_CATEGORIES,
  FRUIT_OPTIONS,
  MEAL_OPTIONS,
  SNACK_OPTIONS,
  FoodIllustration,
  evaluateEatingState,
  resolveFoodConfig,
  type FoodCategory,
} from './foods';
import { useTimer } from '../hooks/useTimer';
import { useStudyStore } from '../stores/useStudyStore';
import type { Game, TV } from './rooms';

function shuffleDigits() {
  const arr = Array.from({ length: 9 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function Phone() {
  const [board, set] = useState(shuffleDigits);
  const [next, advance] = useState(1);
  const [start, begin] = useState(0);
  const [result, finish] = useState(0);
  return (
    <>
      <p>
        {result
          ? 'Finished in ' + result.toFixed(2) + ' seconds'
          : 'Tap 1 to 9 in order. Next up · ' + next}
      </p>
      <div className="phone-grid">
        {board.map((n) => (
          <button
            key={n}
            disabled={n < next}
            onClick={() => {
              if (n !== next) return;
              if (n === 1) begin(performance.now());
              if (n === 9) finish((performance.now() - start) / 1000);
              advance(n + 1);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <button
        onClick={() => {
          advance(1);
          finish(0);
          set(shuffleDigits());
        }}
      >
        Shuffle and restart
      </button>
    </>
  );
}
type Act = (action: string, value?: number) => Promise<boolean> | void;
function Television({ tv, act, offset, busy }: { tv: TV; act: Act; offset: number; busy: boolean }) {
  const [now, tick] = useState(Date.now());
  const [seek, drag] = useState<number | null>(null);
  useEffect(() => {
    tick(Date.now());
    drag(null);
    if (!tv.playing) return;
    const timer = setInterval(() => tick(Date.now()), 50);
    return () => clearInterval(timer);
  }, [tv]);
  const t = seek ?? Math.round(positionAt(tv, now + offset));
  const phase = (t * Math.PI) / 30000;
  function commit() {
    if (seek !== null) {
      const target = seek;
      void Promise.resolve(act(tv.playing ? 'play' : 'pause', target)).finally(() => drag(null));
    }
  }
  return (
    <>
      <svg viewBox="0 0 440 220" aria-label="Orbit, a one minute animated loop">
        <rect width="440" height="220" rx="16" fill="#0b1935" />
        {Array.from({ length: 60 }, (_, j) => (
          <circle
            key={j}
            cx={(j * 71 + t / 500) % 440}
            cy={(j * j * 9) % 220}
            r={(j % 3) * 0.55 + 0.5}
            fill="#faf5ea"
          />
        ))}
        {[1, 2, 3].map((n) => (
          <ellipse key={n} cx="220" cy="110" rx={n * 58} ry={n * 30} stroke="#294970" fill="none" />
        ))}
        <circle cx="220" cy="110" r={20 + 2 * Math.sin(phase * 6)} fill="#ffbf66" />
        {[1, 2, 3].map((n) => (
          <circle
            key={n}
            cx={220 + Math.cos(phase * (4 - n)) * n * 58}
            cy={110 + Math.sin(phase * (4 - n)) * n * 30}
            r={6 + n * 2}
            fill={['', '#6be6c8', '#ff8d82', '#b7a6ff'][n]}
          />
        ))}
      </svg>
      <label>
        Orbit · {Math.floor(t / 1000)} / 60 s
        <input
          aria-label="Seek"
          type="range"
          min={0}
          max={59999}
          value={Math.min(t, 59999)}
          disabled={busy}
          onChange={(e) => drag(Number(e.target.value))}
          onPointerUp={commit}
          onPointerCancel={() => drag(null)}
          onTouchEnd={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
      </label>
      <button disabled={busy} onClick={() => act(tv.playing ? 'pause' : 'play', t)}>
        {tv.playing ? 'Pause' : 'Play'}
      </button>
    </>
  );
}
function ConsoleGame({
  game: g,
  user,
  act,
  busy,
}: {
  game: Game;
  user: string;
  act: Act;
  busy: boolean;
}) {
  const mine = user === g.one || user === g.two;
  return (
    <>
      <p>Two players take turns picking 1–3 stars. Take the last star to win.</p>
      <p className="stars">{'★'.repeat(g.remaining ?? 13)}</p>
      {g.winner && <b>{g.winner === user ? 'You won!' : 'Match complete'}</b>}
      {!g.two || g.winner ? (
        <button disabled={busy || !!(!g.winner && mine)} onClick={() => act('ready')}>
          {g.winner
            ? 'Rematch'
            : mine
              ? 'Waiting for player two'
              : g.one
                ? 'Join match'
                : 'Start match'}
        </button>
      ) : (
        <>
          <p>{!mine ? 'Watching match' : g.turn === user ? 'Your turn' : 'Opponent’s turn'}</p>
          <nav>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                disabled={busy || g.turn !== user || n > (g.remaining || 0)}
                onClick={() => act('take', n)}
              >
                Take {n}
              </button>
            ))}
          </nav>
        </>
      )}
    </>
  );
}
function DeskTimer() {
  const timer = useTimer();
  const store = useStudyStore();
  return (
    <>
      <b>{timer.formatTime(timer.elapsed)}</b>
      <button
        disabled={store.isMutating}
        onClick={() =>
          void (timer.isActive
            ? store.pauseSession()
            : timer.isPaused
              ? store.resumeSession()
              : store.startSession())
        }
      >
        {timer.isActive ? 'Pause' : timer.isPaused ? 'Resume' : 'Start study timer'}
      </button>
      {timer.hasSession && (
        <button disabled={store.isMutating} onClick={() => void store.finishSession()}>
          Finish
        </button>
      )}
    </>
  );
}
export function Activities({
  food,
  foodAt = 0,
  pose,
  close,
  eat,
  lightsOff = false,
  onToggleLights,
  onToggleBenchMode,
  seatChoices,
  onSwitchSeat,
  tv,
  game,
  user,
  act,
  busy,
  offset,
  error,
}: {
  food: string;
  foodAt?: number;
  pose: Pose;
  close: () => void;
  eat: (food: string) => void;
  lightsOff?: boolean;
  onToggleLights?: () => void;
  onToggleBenchMode?: () => void;
  seatChoices?: readonly SeatChoice[];
  onSwitchSeat?: (seat: SeatSlot) => void;
  tv: TV;
  game: Game;
  user: string;
  act: Act;
  busy: boolean;
  offset: number;
  error: string;
}) {
  const [activeCategory, setActiveCategory] = useState<FoodCategory>('fruits');
  const [menuOpen, setMenuOpen] = useState(false);
  const [eatTickMs, setEatTickMs] = useState(() => Date.now());
  const a = pose.action;

  useEffect(() => {
    setMenuOpen(a === 'sit');
  }, [a, pose.item?.id]);

  useEffect(() => {
    if (a !== 'eat') return;
    setEatTickMs(Date.now());
    const id = globalThis.setInterval(() => setEatTickMs(Date.now()), 250);
    return () => globalThis.clearInterval(id);
  }, [a, food, foodAt]);

  if (a === 'phone')
    return (
      <Panel title="Phone · Number sprint" close={close} closeLabel="Close · R">
        <Phone />
      </Panel>
    );
  if (a === 'watch' || a === 'play')
    return (
      <Panel title={a === 'watch' ? 'Campus TV' : 'Star Pile'} close={close} closeLabel="Stand up · R">
        {error && <p role="alert">{error}</p>}
        {a === 'watch' ? (
          <Television {...{ tv, act, offset, busy }} />
        ) : user ? (
          <ConsoleGame {...{ game, user, act, busy }} />
        ) : (
          <p>Join a shared room to play against another student.</p>
        )}
      </Panel>
    );

  const categoryItems =
    activeCategory === 'fruits'
      ? FRUIT_OPTIONS
      : activeCategory === 'meals'
        ? MEAL_OPTIONS
        : activeCategory === 'snacks'
          ? SNACK_OPTIONS
          : DRINK_OPTIONS;
  const selectedCfg = resolveFoodConfig(food);
  const eatState =
    a === 'eat' ? evaluateEatingState(food, foodAt ? eatTickMs - foodAt : 0) : null;
  const phaseLabel =
    eatState?.finished
      ? `Finished ${selectedCfg.name}!`
      : eatState
        ? `${selectedCfg.name} · ${
            selectedCfg.eatingStyle === 'sip' ? 'Sip' : 'Bite'
          } ${eatState.currentBite}/${eatState.bitesTotal}`
        : '';

  return (
    <div className="campus-food-dock">
      {seatChoices && onSwitchSeat && (
        <SeatPicker
          compact
          title={pose.item?.id?.startsWith('bench-') ? 'Bench seat' : 'Sofa seat'}
          choices={seatChoices}
          onPick={onSwitchSeat}
          busy={busy}
        />
      )}
      {(a === 'sit' || a === 'eat') && menuOpen && (
        <div className="campus-fruit-card" role="region" aria-label="Dining and refreshments menu">
          <div className="campus-fruit-header">
            <span>Dining menu</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {a === 'eat' && (
                <button type="button" onClick={() => setMenuOpen(false)}>
                  Back
                </button>
              )}
              <button type="button" onClick={() => setMenuOpen(false)}>
                Close
              </button>
            </div>
          </div>
          <div className="campus-food-tabs" role="tablist" aria-label="Food categories">
            {FOOD_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={activeCategory === cat.id}
                aria-pressed={activeCategory === cat.id}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="campus-fruit-grid">
            {categoryItems.map((item) => {
              const isSelected = a === 'eat' && selectedCfg.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`food-card ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    eat(item.id);
                    setMenuOpen(false);
                  }}
                >
                  <FoodIllustration config={item} />
                  <span>{item.name}</span>
                  <small>
                    {item.servingSetup} · {item.bitesTotal}{' '}
                    {item.eatingStyle === 'sip' ? 'sips' : 'bites'}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="campus-action activity">
        {a === 'study' ? (
          <DeskTimer />
        ) : a === 'sleep' ? (
          <>
            <span>{lightsOff ? '🌙 Sleeping (lights off)' : '🛏️ Sleeping comfortably…'}</span>
            {onToggleLights && (
              <button type="button" onClick={onToggleLights}>
                {lightsOff ? '☀️ Switch on lights' : '🌙 Switch off lights'}
              </button>
            )}
          </>
        ) : a === 'read' || a === 'rest' ? (
          <>
            <span>
              {a === 'read'
                ? '📖 Reading at campus bench'
                : pose.item?.id?.startsWith('bench-')
                  ? '🪑 Sitting comfortably on bench'
                  : '🛋️ Relaxing'}
            </span>
            {pose.item?.id?.startsWith('bench-') && onToggleBenchMode && (
              <button type="button" onClick={onToggleBenchMode}>
                {a === 'read' ? '🌿 Just relax' : '📖 Hold book'}
              </button>
            )}
          </>
        ) : a === 'eat' && eatState ? (
          <>
            <div className="campus-eat-status">
              <span style={{ fontSize: 13 }}>{phaseLabel}</span>
              <div className="campus-eat-progress" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.round((1 - eatState.remainingRatio) * 100)}%`,
                  }}
                />
              </div>
            </div>
            {eatState.finished && (
              <button type="button" onClick={() => eat(selectedCfg.id)}>
                Eat again
              </button>
            )}
            <button type="button" onClick={() => setMenuOpen((prev) => !prev)}>
              {menuOpen ? 'Hide menu' : 'Change food'}
            </button>
          </>
        ) : (
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? 'Hide menu' : 'Choose food & drinks'}
          </button>
        )}
        <button type="button" disabled={busy} onClick={close}>
          {a === 'sleep' ? 'Wake up · R' : 'Stand up · R'}
        </button>
      </div>
    </div>
  );
}
