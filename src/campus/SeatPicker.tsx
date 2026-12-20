import type { SeatChoice, SeatSlot } from './seating';

const SEAT_LABELS: Record<SeatSlot, string> = {
  left: 'Left',
  middle: 'Middle',
  right: 'Right',
};

export function SeatPicker({
  title,
  choices,
  onPick,
  onClose,
  busy = false,
  compact = false,
}: {
  title: string;
  choices: readonly SeatChoice[];
  onPick: (seat: SeatSlot) => void;
  onClose?: () => void;
  busy?: boolean;
  compact?: boolean;
}) {
  const noFreeSeat = choices.every((choice) => choice.occupied || choice.current);
  return (
    <div
      className={`campus-seat-picker${compact ? ' is-compact' : ''}`}
      role={compact ? 'group' : 'dialog'}
      aria-label={title}
    >
      <div className="campus-seat-head">
        <strong>{title}</strong>
        {onClose && (
          <button type="button" aria-label="Close seat chooser" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <div className="campus-seat-options">
        {choices.map((choice) => {
          const state = choice.current ? 'Your seat' : choice.occupied ? 'Occupied' : 'Available';
          return (
            <button
              key={choice.seat}
              type="button"
              className={`campus-seat-option${choice.current ? ' is-current' : ''}`}
              disabled={busy || choice.occupied || choice.current}
              aria-pressed={choice.current}
              aria-label={`${SEAT_LABELS[choice.seat]} seat · ${state}`}
              onClick={() => {
                if (!choice.occupied && !choice.current) onPick(choice.seat);
              }}
            >
              <span>{SEAT_LABELS[choice.seat]}</span>
              <small>{state}</small>
            </button>
          );
        })}
      </div>
      {noFreeSeat && <p className="campus-seat-note">No free seats right now.</p>}
    </div>
  );
}
