// Parent gate (architecture §10, ADR-0006): the gear is a HoldButton (3 s of real time); after the
// hold the PinPad opens; the right PIN (from settings) closes it and calls `onUnlock`. A short tap
// does nothing; "Otkaži" closes the pad.
import { useState } from 'preact/hooks';
import { settings } from '../../app/state';
import { strings } from '../strings';
import { HoldButton } from './HoldButton';
import { GearIcon } from './icons';
import { PinPad } from './PinPad';

export interface ParentGateProps {
  onUnlock: () => void;
  /** Class of the gear button (its position on the screen). */
  class?: string;
}

export function ParentGate({ onUnlock, class: className }: ParentGateProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HoldButton
        class={className}
        testId="parent-gear"
        label={strings.parentGate.gear}
        onHold={() => setOpen(true)}
      >
        <GearIcon />
      </HoldButton>
      {open && (
        <PinPad
          pin={settings.value.pin}
          onCancel={() => setOpen(false)}
          onSuccess={() => {
            setOpen(false);
            onUnlock();
          }}
        />
      )}
    </>
  );
}
