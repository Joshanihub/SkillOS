"use client";

import { useFormStatus } from "react-dom";

interface SignInSubmitButtonProps {
  id: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function SignInSubmitButton({
  id,
  className,
  style,
  children,
}: SignInSubmitButtonProps): React.JSX.Element {
  const { pending } = useFormStatus();
  const isLoading = pending;

  return (
    <button
      type="submit"
      disabled={isLoading}
      className={className}
      id={id}
      style={style}
    >
      {isLoading ? "Redirecting…" : children}
    </button>
  );
}
