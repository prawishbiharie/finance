"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import { toDate, toIso } from "@/lib/dates";
import { setOpeningDate } from "@/server/actions";

/** Changes the day the account really held its opening balance. */
export function OpeningDateButton({ entryId, date, today }: { entryId: string; date: string; today: string }) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(date);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    const result = await setOpeningDate(entryId, value).finally(() => setPending(false));
    if (!result.ok) return toast.error(result.error);
    toast.success("Date changed");
    setOpen(false);
  }

  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <CalendarDays className="size-4" /> Change date
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Change date</DialogTitle>
        <DialogDescription>The day your bank showed this balance. Transactions after it change the balance.</DialogDescription>
        <div className="mt-4">
          <DatePicker label="Balance date" value={toDate(value)} onChange={(picked) => picked && setValue(toIso(picked))} max={toDate(today)} />
        </div>
        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
