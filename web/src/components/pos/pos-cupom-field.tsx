"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Tag, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatBRL } from "@/components/ordermanager/constants";

export type CupomDisponivel = {
  codigo: string;
  tipo: "percent" | "valor" | "frete";
  desconto: number;
  minimo: number;
  primeira_compra: boolean;
};

function descricaoCupom(c: CupomDisponivel): string {
  if (c.tipo === "frete") return "Frete grátis";
  if (c.tipo === "percent") return `${Number(c.desconto.toFixed(2)).toLocaleString("pt-BR")}% de desconto`;
  return `${formatBRL(c.desconto)} de desconto`;
}

export function PosCupomField({
  subtotal,
  taxaEntrega,
  tipoPedido,
  clienteId,
  cupom,
  cupons,
  onCupomChange,
}: {
  subtotal: number;
  taxaEntrega: number;
  tipoPedido: string;
  clienteId: number | null;
  cupom: { codigo: string; valor: number } | null;
  cupons: CupomDisponivel[];
  onCupomChange: (c: { codigo: string; valor: number } | null) => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [validando, setValidando] = useState(false);
  const [aberto, setAberto] = useState(false);

  async function aplicar(codigoInformado: string) {
    const codigoLimpo = codigoInformado.trim().toUpperCase();
    if (!codigoLimpo || validando) return;
    setValidando(true);
    try {
      const res = await fetch("/api/pos/cupom-validar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo: codigoLimpo, subtotal, tipo: tipoPedido, taxa: taxaEntrega, cliente_id: clienteId ?? 0 }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Cupom inválido.");
        return;
      }
      onCupomChange({ codigo: data.codigo, valor: data.valor });
      setCodigo("");
      setAberto(false);
      toast.success("Cupom aplicado.");
    } catch {
      toast.error("Erro ao validar cupom.");
    } finally {
      setValidando(false);
    }
  }

  if (cupom) {
    return (
      <div className="flex h-12 items-center justify-between rounded-xl border bg-primary/5 px-3.5">
        <span className="flex items-center gap-2 text-sm font-medium text-primary">
          <Tag className="size-4" /> {cupom.codigo}
        </span>
        <button
          type="button"
          onClick={() => onCupomChange(null)}
          className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  const filtro = codigo.trim().toUpperCase();
  const lista = filtro ? cupons.filter((c) => c.codigo.includes(filtro)) : cupons;

  return (
    <Popover
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) setCodigo("");
      }}
    >
      <PopoverTrigger
        disabled={validando}
        className="flex h-12 w-full items-center gap-2 rounded-xl border bg-transparent px-3.5 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-muted/40 disabled:opacity-60 data-popup-open:bg-muted/40"
      >
        <Tag className="size-4 shrink-0" />
        <span className="flex-1 truncate">Selecione um cupom de desconto</span>
        <ChevronDown className={`size-4 shrink-0 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={6}
        initialFocus={false}
        className="w-(--anchor-width) min-w-64 p-1.5 shadow-lg data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2"
      >
        <div className="scrollbar-hidden max-h-[min(15rem,var(--available-height))] overflow-y-auto">
          {lista.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              {filtro ? "Nenhum cupom com esse código. Aperte Enter para validar mesmo assim." : "Nenhum cupom disponível."}
            </p>
          ) : (
            lista.map((c) => {
              const falta = c.minimo > 0 && subtotal < c.minimo ? c.minimo - subtotal : 0;
              return (
                <button
                  key={c.codigo}
                  type="button"
                  disabled={validando || falta > 0}
                  onClick={() => aplicar(c.codigo)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{c.codigo}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {descricaoCupom(c)}
                      {c.minimo > 0 ? ` · mín. ${formatBRL(c.minimo)}` : ""}
                      {c.primeira_compra ? " · 1ª compra" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-primary">
                    {falta > 0 ? `Faltam ${formatBRL(falta)}` : "Aplicar"}
                  </span>
                </button>
              );
            })
          )}
        </div>
        <div className="mt-1.5 border-t pt-1.5">
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                aplicar(codigo);
              }
            }}
            name="pdv-cupom-busca"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Buscar ou digitar o código"
            disabled={validando}
            className="h-9 w-full rounded-lg bg-muted/60 px-3 text-sm uppercase outline-none placeholder:normal-case placeholder:text-muted-foreground/80"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
