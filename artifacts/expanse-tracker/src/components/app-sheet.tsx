import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Drawer as DrawerPrimitive } from "vaul";
import { X } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useVisibleArea } from "@/hooks/use-visible-area";

interface AppSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  closeTestId: string;
  onOpenAutoFocus?: (event: Event) => void;
  children: ReactNode;
}

/** Bottom sheet on phones (drag down to close), centred dialog on larger screens. */
export function AppSheet({ open, onOpenChange, title, closeTestId, onOpenAutoFocus, children }: AppSheetProps) {
  const isMobile = useIsMobile();
  const close = () => onOpenChange(false);
  const area = useVisibleArea(open && isMobile);
  const body = useRef<HTMLDivElement>(null);

  // The sheet gets shorter when the keyboard opens, which can hide the field being typed in
  useEffect(() => {
    const field = document.activeElement;
    if (area?.keyboardOpen && body.current?.contains(field)) field?.scrollIntoView({ block: "nearest" });
  }, [area?.keyboardOpen, area?.height]);

  if (isMobile) {
    return (
      <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange} autoFocus>
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Overlay className="fixed inset-0 z-40 bg-(--overlay)" />
          <DrawerPrimitive.Content
            aria-describedby={undefined}
            onOpenAutoFocus={onOpenAutoFocus}
            // The drawer also sizes itself around the keyboard, but it measures while still
            // sliding in and ends up with its top above the screen. Hence the "!" overrides.
            style={
              area
                ? ({ "--visible-bottom": `${area.bottom}px`, "--visible-height": `${area.height}px` } as CSSProperties)
                : undefined
            }
            className="fixed inset-x-0 bottom-(--visible-bottom,0px)! z-50 flex h-auto! max-h-[min(92dvh,calc(var(--visible-height,100dvh)-0.5rem))] flex-col rounded-t-3xl border-t bg-card outline-none"
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-border" />
            <SheetHeader
              title={<DrawerPrimitive.Title className="font-serif text-2xl">{title}</DrawerPrimitive.Title>}
              onClose={close}
              closeTestId={closeTestId}
            />
            {/* While typing, a swipe here scrolls the form. Dragging the sheet would close the keyboard. */}
            <div
              ref={body}
              data-vaul-no-drag={area?.keyboardOpen ? "" : undefined}
              className="flex min-h-0 flex-1 flex-col"
            >
              {children}
            </div>
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    );
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-(--overlay) duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={onOpenAutoFocus}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-full max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border bg-card shadow-lg outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <SheetHeader
            title={<DialogPrimitive.Title className="font-serif text-2xl">{title}</DialogPrimitive.Title>}
            onClose={close}
            closeTestId={closeTestId}
          />
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SheetHeader({ title, onClose, closeTestId }: { title: ReactNode; onClose: () => void; closeTestId: string }) {
  return (
    <div className="flex shrink-0 items-center justify-between pl-5 pr-3 pt-2 md:pt-4">
      {title}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        data-testid={closeTestId}
        className="grid size-11 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <X size={18} />
      </button>
    </div>
  );
}
