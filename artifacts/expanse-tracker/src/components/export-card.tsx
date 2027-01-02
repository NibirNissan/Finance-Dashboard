import { useState } from "react";
import { listExpenses, listIncomes } from "@workspace/api-client-react";
import { Database, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { localDay } from "@/lib/expense-draft";
import { recordsCsv, recordsXlsx } from "@/lib/export-records";

const FORMATS = [
  { type: "xlsx", label: "Excel", icon: FileSpreadsheet },
  { type: "csv", label: "CSV", icon: FileText },
] as const;
type Format = (typeof FORMATS)[number]["type"];

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Phones can still be reading the file after the click
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Every expense and income, as a file to keep or open in a spreadsheet. */
export function ExportCard() {
  const { toast } = useToast();
  const [making, setMaking] = useState<Format | null>(null);

  const download = async (format: Format) => {
    setMaking(format);
    try {
      // Asked for again, not taken from the screen: a backup has to be complete
      const [expenses, incomes] = await Promise.all([listExpenses(), listIncomes()]);
      if (expenses.length + incomes.length === 0) {
        toast({ title: "Nothing to download yet", description: "Add an expense or income first." });
        return;
      }
      const file =
        format === "xlsx"
          ? await recordsXlsx(expenses, incomes)
          : new Blob([recordsCsv(expenses, incomes)], { type: "text/csv;charset=utf-8" });
      saveFile(file, `expense-tracker-${localDay()}.${format}`);
    } catch {
      toast({
        title: "Couldn’t make the file",
        description: "Check your connection, then try again.",
        variant: "destructive",
      });
    } finally {
      setMaking(null);
    }
  };

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-6">
      <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-2 flex items-center gap-2">
        <Database className="w-4 h-4" /> Your data
      </h2>
      <p className="text-sm text-muted-foreground">
        Download all your expenses and income, from every month. Keep the file as a backup.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {FORMATS.map(({ type, label, icon: Icon }) => (
          <Button
            key={type}
            type="button"
            variant="outline"
            disabled={making !== null}
            onClick={() => void download(type)}
            data-testid={`button-export-${type}`}
            aria-label={`Download as ${label}`}
            className="h-11 rounded-xl"
          >
            {making === type ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Icon className="w-4 h-4 mr-2" />}
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
