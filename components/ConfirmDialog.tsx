import { useEffect, useRef } from 'react';

type Props = {
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onClose: () => void;
};

export default function ConfirmDialog({ title, text, confirm, cancel, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="confirm-title" aria-describedby="confirm-text" onClose={onClose}>
      <h2 id="confirm-title" className="panel-title">{title}</h2>
      <p id="confirm-text" className="mt-2 text-[var(--cs-fg-soft)]">{text}</p>
      <div className="flex flex-wrap justify-end gap-3 mt-6">
        <button type="button" className="btn" autoFocus onClick={() => dialog.current?.close()}>{cancel}</button>
        <button type="button" className="btn btn-stop"
          onClick={() => {
            dialog.current?.close();
            onConfirm();
          }}>
          {confirm}
        </button>
      </div>
    </dialog>
  );
}
