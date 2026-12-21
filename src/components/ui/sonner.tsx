import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-[#4d7c0f]" />,
        info: <InfoIcon className="size-4 text-violet" />,
        warning: <TriangleAlertIcon className="size-4 text-[#b45309]" />,
        error: <OctagonXIcon className="size-4 text-[#b3263c]" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[12px] !border-[1.5px] !border-ink !bg-paper !font-sans !text-ink !shadow-[3px_3px_0_#1d1236]",
          description: "!text-muted",
          actionButton: "!rounded-[8px] !border !border-ink !bg-sun !font-bold !text-ink",
          cancelButton: "!rounded-[8px] !bg-paper-2 !text-ink",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
