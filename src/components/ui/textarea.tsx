import { cn } from "@/lib/utils";
import { fieldBase } from "./styles";

/**
 * Plain styled textarea. Inside a Base UI Field, use it through `render` so the
 * Field wires up the label, description and validation:
 * `<FieldControl render={<Textarea />} />`
 */
export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(fieldBase, "min-h-20 resize-y py-2", className)}
      {...props}
    />
  );
}
