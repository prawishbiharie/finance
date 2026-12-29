import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  Eye,
  EyeOff,
  Minus,
  Plus,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

/** Lucide icons sized to the surrounding text (1em) by default. */
function sized(Icon: LucideIcon) {
  return function SizedIcon(props: LucideProps) {
    return <Icon size="1em" aria-hidden="true" {...props} />;
  };
}

export const CheckIcon = sized(Check);
export const ChevronDownIcon = sized(ChevronDown);
export const ChevronUpIcon = sized(ChevronUp);
export const ChevronRightIcon = sized(ChevronRight);
export const XIcon = sized(X);
export const MinusIcon = sized(Minus);
export const PlusIcon = sized(Plus);
export const EyeIcon = sized(Eye);
export const EyeOffIcon = sized(EyeOff);

export function DotIcon(props: LucideProps) {
  return <Circle size="0.5em" fill="currentColor" aria-hidden="true" {...props} />;
}
