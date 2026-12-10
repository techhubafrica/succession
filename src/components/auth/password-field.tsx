"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({
  id,
  name,
  label,
  value,
  defaultValue,
  onChange,
  autoComplete,
  required,
}: {
  id?: string;
  name?: string;
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="field-label" htmlFor={id}>
      {label}
      <span className="password-wrap">
        <input
          id={id}
          name={name}
          className="field password-input"
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        />
        <button type="button" className="password-toggle" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((current) => !current)}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );
}
