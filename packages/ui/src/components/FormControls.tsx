import type { ComponentProps } from "react";

function formControlClassName(className?: string) {
  return className ? `pos-form-control ${className}` : "pos-form-control";
}

export function FormInput({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={formControlClassName(className)} />;
}

export function FormSelect({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={formControlClassName(className)} />;
}

export function FormTextarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={formControlClassName(className)} />;
}
