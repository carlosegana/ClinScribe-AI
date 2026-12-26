import { FormEvent, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { mailConfigured, sendPrescription, type PrescriptionPayload } from '@/lib/api';
import Icon from './icons';

type Props = {
  prescription: PrescriptionPayload;
  message: string;
  onClose: () => void;
  onSent: (to: string) => void;
};

const ATTACHMENT =
  'Your medical prescription is attached to this email as a PDF. Please review it carefully and follow the ' +
  'directions as written. If anything is unclear, contact me before you start the treatment.';

export default function SendDialog({ prescription, message: draft, onClose, onSent }: Props) {
  const { getToken } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const [to, setTo] = useState('');
  const [message, setMessage] = useState([draft.trim(), ATTACHMENT].filter(Boolean).join('\n\n'));
  const [sending, setSending] = useState(false);
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    mailConfigured(getToken).then(setAvailable, () => {});
  }, [getToken]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await sendPrescription(getToken, { to: to.trim(), message, prescription });
      onSent(to.trim());
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="send-title" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="send-title" className="panel-title">Send to {prescription.patient.name}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>

        {!available && (
          <p className="notice mt-4">
            Email is not set up on this server yet. Add the SMTP settings from <code>env.local.example</code>, or
            download the PDF and send it yourself.
          </p>
        )}

        <label className="field mt-5">
          <span>Patient&apos;s email</span>
          <input type="email" required autoFocus value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" />
        </label>
        <label className="field mt-4">
          <span>Personal message</span>
          <textarea rows={9} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <p className="text-[13px] text-[var(--cs-fg-dim)] mt-3">
          The email also explains the diagnosis, each medicine, the instructions and the warning signs in a
          clear layout. The PDF is attached automatically.
        </p>
        {error && <p className="notice notice-error mt-4" role="alert">{error}</p>}

        <div className="flex justify-end gap-3 mt-6">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={sending || !available}>
            {sending ? <span className="spinner" /> : <Icon name="mail" />} {sending ? 'Sending…' : 'Send email'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
