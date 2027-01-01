import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Asks before removing a ledger entry. Open while there is an `entry`. */
export function ConfirmRemove<T>({
  entry,
  onClose,
  onRemove,
}: {
  entry: T | undefined;
  onClose: () => void;
  onRemove: (entry: T) => Promise<unknown>;
}) {
  const [isRemoving, setIsRemoving] = useState(false);

  return (
    <AlertDialog open={!!entry} onOpenChange={(open) => !open && !isRemoving && onClose()}>
      <AlertDialogContent className="w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-card">
        <div className="grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive"><Trash2 size={20} /></div>
        <div>
          <AlertDialogTitle className="font-serif text-2xl font-normal">Remove this entry?</AlertDialogTitle>
          <AlertDialogDescription className="mt-1">This can’t be undone, but your other entries will stay right where they are.</AlertDialogDescription>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <AlertDialogCancel disabled={isRemoving} data-testid="button-cancel-delete" className="mt-0 h-11">Keep it</AlertDialogCancel>
          <button
            disabled={isRemoving}
            onClick={async () => {
              if (!entry) return;
              setIsRemoving(true);
              await onRemove(entry);
              setIsRemoving(false);
              onClose();
            }}
            data-testid="button-confirm-delete"
            className="flex h-11 items-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-destructive-foreground transition disabled:opacity-60"
          >
            {isRemoving && <Loader2 size={14} className="animate-spin" />}Remove
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
