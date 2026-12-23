import { useState } from 'react';
import type { PaymentInfo } from '../domain/commands/bookings';
import { toCents, toInput, type Cents } from '../lib/money';
import { AmountField } from './Field';
import { PaymentFields, usePayment } from './Inputs';
import { Sheet } from './Sheet';

interface Props {
  title: string;
  message?: string;
  confirmLabel: string;
  accountLabel: string;
  /** Suggested amount, which can be changed. */
  amount: Cents;
  onSave: (amount: Cents, payment: PaymentInfo) => Promise<unknown>;
  onClose: () => void;
}

/** Amount plus payment details. Mount it only while open, so it starts fresh each time. */
export function MoneySheet({ title, message, confirmLabel, accountLabel, amount, onSave, onClose }: Props) {
  const [text, setText] = useState(toInput(Math.max(0, amount)));
  const [payment, setPayment] = usePayment();
  return (
    <Sheet
      visible
      title={title}
      message={message}
      confirmLabel={confirmLabel}
      onConfirm={async () => {
        await onSave(toCents(text), payment);
        onClose();
      }}
      onClose={onClose}>
      <AmountField label="Amount" value={text} onChangeText={setText} />
      <PaymentFields value={payment} onChange={setPayment} accountLabel={accountLabel} />
    </Sheet>
  );
}
