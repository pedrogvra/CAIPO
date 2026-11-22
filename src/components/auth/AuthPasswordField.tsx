'use client';
import { useState } from 'react';

export default function AuthPasswordField({ id, label, value, onChange, autoComplete = 'current-password', placeholder = 'Digite sua senha', describedBy, invalid, required }: {
  id: string; label: string; value: string; onChange: (value: string) => void;
  autoComplete?: string; placeholder?: string; describedBy?: string; invalid?: boolean; required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return <>
    <label className="auth-form-label" htmlFor={id}>{label}</label>
    <div className="auth-password-field">
      <input id={id} name={id} className="auth-form-input" type={visible ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} aria-describedby={describedBy} aria-invalid={invalid} required={required} />
      <button type="button" className="auth-password-toggle" aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'} aria-controls={id} aria-pressed={visible} onClick={() => setVisible(!visible)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.275" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1.5 9s3-4.5 7.5-4.5S16.5 9 16.5 9s-3 4.5-7.5 4.5S1.5 9 1.5 9Z" />
          <circle cx="9" cy="9" r="1.875" />
          {visible && (
            <>
              <path d="M3 3l12 12" stroke="var(--access-field)" strokeWidth="3.6" />
              <path d="M3 3l12 12" />
            </>
          )}
        </svg>
      </button>
    </div>
  </>;
}
