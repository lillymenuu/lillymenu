"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Tag, X } from "lucide-react";
import { Input } from "@/components/ui/input";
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
    <div className="rounded-xl border">
      <div className="relative">
        <Tag className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value.toUpperCase());
            setAberto(true);
          }}
          onClick={() => setAberto((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Enter") aplicar(codigo);
            if (e.key === "Escape") setAberto(false);
          }}
          placeholder="Selecione um cupom de desconto"
          disabled={validando}
          className="h-12 rounded-xl border-0 pr-9 pl-10 text-sm uppercase placeholder:normal-case"
        />
        <ChevronDown
          className={`pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground transition-transform ${aberto ? "rotate-180" : ""}`}
        />
      </div>

      {aberto ? (
        <div className="max-h-56 overflow-y-auto border-t p-1.5">
          {lista.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              Nenhum cupom com esse código na lista. Aperte Enter para validar mesmo assim.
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
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{c.codigo}</span>
                    <span className="block text-xs text-muted-foreground">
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
      ) : null}
    </div>
  );
}
