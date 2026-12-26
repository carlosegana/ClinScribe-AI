import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { suggest, type Regimen, type Suggestion } from '@/lib/suggestions';
import Icon from './icons';

type Props = {
  value: string;
  onChange: (value: string) => void;
  drugs: string[];
  regimens: Regimen[];
  onForget: (text: string) => void;
};

export default function Notes({ value, onChange, drugs, regimens, onForget }: Props) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState('');

  const suggestions = useMemo(() => suggest(value, caret, drugs, regimens), [value, caret, drugs, regimens]);
  const completing = Boolean(suggestions[0]?.typed) && dismissed !== value;

  function insert({ insert: text, from, to }: Suggestion) {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(from, to);
    // Deprecated, but the only way to insert text that Ctrl+Z can undo
    if (!document.execCommand('insertText', false, text)) {
      onChange(value.slice(0, from) + text + value.slice(to));
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!completing) return;
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insert(suggestions[0]);
    } else if (e.key === 'Escape') {
      setDismissed(value);
    }
  }

  return (
    <div className="grid lg:grid-cols-[3fr_2fr] gap-x-6 gap-y-3 mt-5">
      <label className="field">
        <span>Diagnosis, medicines, treatment</span>
        <textarea ref={area} id="notes" rows={7} maxLength={8000} value={value} aria-describedby="notes-hint"
          onChange={(e) => {
            onChange(e.target.value);
            setCaret(e.target.selectionEnd);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionEnd)}
          onKeyDown={onKeyDown}
          placeholder={'mechanical low back pain\nibuprofen 400 q8h x5d\nrelative rest, local heat\nlumbar x-ray, follow up in 5 days'} />
      </label>

      <div>
        <p className="text-[13px] font-semibold text-[var(--cs-fg-soft)]">{completing ? 'Complete with' : 'You often prescribe'}</p>
        {suggestions.length > 0 && (
          <ul className="suggestions" data-completing={completing}>
            {suggestions.map((s) => (
              <li key={s.label}>
                <button type="button" onClick={() => insert(s)}>{s.label}</button>
                {s.saved && (
                  <button type="button" className="forget" aria-label={`Forget ${s.label}`} onClick={() => onForget(s.label)}>
                    <Icon name="close" className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p id="notes-hint" className="text-[13px] text-[var(--cs-fg-dim)] mt-2">
          {completing
            ? 'Tab inserts the first one, Esc ignores it.'
            : suggestions.length > 0
              ? 'Click to add it to your notes.'
              : 'Shorthand is fine. Type three letters of a medicine to complete it. The treatments you send will be listed here to reuse.'}
        </p>
      </div>
    </div>
  );
}
