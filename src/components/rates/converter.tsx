"use client";

import { ArrowLeftRight, ArrowUpDown } from "lucide-react";
import { useId, useState } from "react";

import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { convert, parseAmount } from "@/lib/money";

/** What 1 unit of a currency is worth in the base currency: when selling it, and to buy it. */
export type ConverterRate = { code: string; sell: string; buy: string };

/** "Convert" with the converter in a dialog. */
export function ConverterButton({ rates }: { rates: ConverterRate[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <ArrowLeftRight className="size-4" /> Convert
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Converter</DialogTitle>
          <DialogDescription>At the latest rates.</DialogDescription>
          <div className="mt-4">
            <ConverterFields rates={rates} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Converts through the base currency: what you get for one, spent on buying the other. */
function ConverterFields({ rates }: { rates: ConverterRate[] }) {
  const format = useFormat();
  const [amount, setAmount] = useState("100");
  const id = useId();
  const [from, setFrom] = useState(rates[1]?.code ?? rates[0].code);
  const [to, setTo] = useState(rates[0].code);
  const items = rates.map((rate) => ({ value: rate.code, label: rate.code }));
  const source = rates.find((rate) => rate.code === from);
  const target = rates.find((rate) => rate.code === to);
  // Read as every other amount field reads it: "1,000" is refused, not taken for one.
  const units = parseAmount(amount, from);
  // What one of the first is worth in the second.
  const rate = source && target ? (from === to ? 1 : Number(source.sell) / Number(target.buy)) : undefined;
  const result =
    source && target && units !== null
      ? format.money(from === to ? units : convert(units, source.sell, to, target.buy), to)
      : "—";

  const picker = (label: string, chosen: string, onChange: (code: string) => void) => (
    <Select items={items} value={chosen} onValueChange={(next) => next && onChange(next as string)}>
      {/* The kit's trigger is at least 10rem wide; a currency code needs far less. */}
      <SelectTrigger aria-label={label} className="w-28 min-w-0 shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  // Both sides have the same shape: a label, then the amount with its currency beside it.
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="mb-1.5 text-sm font-medium">
        Amount
      </label>
      <div className="flex gap-2">
        <Input id={id} className="min-w-0 flex-1" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        {picker("From currency", from, setFrom)}
      </div>

      <div className="my-3 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <Button
          variant="outline"
          size="icon"
          className="rounded-full"
          aria-label="Swap currencies"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          <ArrowUpDown className="size-4" />
        </Button>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      <span className="mb-1.5 text-sm font-medium">Converted</span>
      <div className="flex items-start gap-2">
        {/* Grows downwards: a large amount in a weak currency is long. */}
        <output className="flex min-h-9 min-w-0 flex-1 items-center rounded-lg bg-muted px-3 py-1 text-lg font-semibold break-all tabular-nums">
          {result}
        </output>
        {picker("To currency", to, setTo)}
      </div>

      {rate !== undefined && from !== to && (
        <p className="mt-3 text-center text-sm text-muted-foreground tabular-nums">
          1 {from} = {format.rate(rate)} {to}
        </p>
      )}
    </div>
  );
}
