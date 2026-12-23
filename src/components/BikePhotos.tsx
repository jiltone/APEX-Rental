import type { Picked } from './Attachments';
import { ProofPhotos, useSaveProofPhotos, type ProofChanges, type ProofGroup, type SlotKey } from './ProofPhotos';

const slot = (kind: ProofGroup['slots'][number]['kind'], label: string, caption = label) => ({
  kind,
  side: 'front' as const,
  label,
  caption,
});

/** Proof for the bike profile. Only insurance is required, before the bike is rented. */
const GROUPS: ProofGroup[] = [
  {
    title: 'The bike',
    slots: [slot('bike_photo', 'Bike photo'), slot('odometer', 'Mileage (odometer)', 'Mileage')],
  },
  {
    title: 'Registration and numbers',
    slots: [
      slot('registration', 'Registration certificate (CR)', 'Registration (CR)'),
      slot('engine_number', 'Engine number'),
      slot('chassis_number', 'Chassis number'),
    ],
  },
  {
    title: 'Papers',
    slots: [
      { ...slot('insurance', 'Insurance certificate', 'Insurance'), need: 'required' as const },
      slot('revenue_licence', 'Revenue licence'),
      slot('service', 'Latest service record', 'Service record'),
      slot('purchase', 'Purchase receipt or invoice', 'Purchase receipt'),
      slot('finance', 'Finance or lease agreement', 'Finance agreement'),
    ],
  },
];

export type BikePhotoChanges = ProofChanges;

/** Saves chosen photos to a bike. */
export const useSaveBikePhotos = () => useSaveProofPhotos('bikes', GROUPS);

interface Props {
  bikeId?: string;
  changes: BikePhotoChanges;
  onChange: (slot: SlotKey, photo: Picked | null) => void | Promise<void>;
}

/** Photos that back up the bike's profile: the bike, its numbers and its papers. */
export function BikePhotos({ bikeId, changes, onChange }: Props) {
  return (
    <ProofPhotos
      title="Photos and papers"
      groups={GROUPS}
      ownerId={bikeId}
      changes={changes}
      onChange={onChange}
      note="Insurance is needed before the bike can be rented; the rest are optional. When you renew insurance or the revenue licence, tap the old photo and retake it. For PDF copies, use Other documents below."
    />
  );
}
