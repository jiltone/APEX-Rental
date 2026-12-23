import { REQUIRED_ID_PHOTOS } from '../domain/commands/customers';
import type { IdSide } from '../domain/types';
import type { Picked } from './Attachments';
import { ProofPhotos, useSaveProofPhotos, type ProofChanges, type ProofGroup, type SlotKey } from './ProofPhotos';

const SIDES: IdSide[] = ['front', 'back'];
const CAPTION: Record<IdSide, string> = { front: 'Front', back: 'Back' };

const GROUPS: ProofGroup[] = (
  [
    { kind: 'nic', title: 'NIC or passport' },
    { kind: 'driving_licence', title: 'Driving licence' },
  ] as const
).map(({ kind, title }) => ({
  title,
  slots: SIDES.map((side) => ({
    kind,
    side,
    label: `${title}, ${side}`,
    caption: CAPTION[side],
    need: REQUIRED_ID_PHOTOS.some((r) => r.kind === kind && r.side === side) ? 'required' : 'optional',
  })),
}));

export type IdChanges = ProofChanges;

/** Saves chosen ID photos to a customer. */
export const useSaveIdPhotos = () => useSaveProofPhotos('customers', GROUPS);

interface Props {
  customerId?: string;
  changes: IdChanges;
  onChange: (slot: SlotKey, photo: Picked | null) => void | Promise<void>;
}

/** Front and back photos of the customer's NIC or passport and driving licence. */
export function IdPhotos({ customerId, changes, onChange }: Props) {
  return (
    <ProofPhotos
      title="ID photos"
      groups={GROUPS}
      ownerId={customerId}
      changes={changes}
      onChange={onChange}
      note="Needed before booking: the front of the NIC or passport and both sides of the driving licence. Tap the camera to take a photo, or the picture icon to choose one. Make sure the writing is sharp."
    />
  );
}
