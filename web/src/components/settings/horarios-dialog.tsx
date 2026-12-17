"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Moon, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConfiguracoesDetalhe } from "@/lib/settings";
import { DIAS_SEMANA_LONGO } from "@/lib/settings";
import { erroTurnos, viraDia, type Turno } from "@/lib/horarios";

type HorariosCfg = ConfiguracoesDetalhe["horarios"];
/* Ate 2 turnos por dia (ex.: almoco e jantar); um turno pode passar da meia-noite (fim <= inicio). */
type Linha = { dia: number; aberto: boolean; inicio: string; fim: string; turno2: Turno | null };

function montarLinhas(horarios: HorariosCfg): Linha[] {
  return [1, 2, 3, 4, 5, 6, 7].map((dia) => {
    const h = horarios.por_dia[String(dia)];
    return h
      ? { dia, aberto: true, inicio: h.inicio, fim: h.fim, turno2: h.turno2?.inicio && h.turno2?.fim ? { inicio: h.turno2.inicio, fim: h.turno2.fim } : null }
      : { dia, aberto: false, inicio: "13:00", fim: "19:00", turno2: null };
  });
}

function turnosDaLinha(l: Linha): Turno[] {
  return l.turno2 ? [{ inicio: l.inicio, fim: l.fim }, l.turno2] : [{ inicio: l.inicio, fim: l.fim }];
}

/* Sugestao do 2o turno: comeca 1h depois do fim do 1o e vai ate 23:00 (ou ate a meia-noite se ja for tarde). */
function sugestaoTurno2(fim: string): Turno {
  const [h, m] = fim.split(":").map(Number);
  const ini = Math.min(((h || 0) + 1) * 60 + (m || 0), 22 * 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { inicio: `${pad(Math.floor(ini / 60))}:${pad(ini % 60)}`, fim: ini < 23 * 60 ? "23:00" : "00:00" };
}

function CampoHora({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Input type="time" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 rounded-full border-0 bg-muted/60 pr-3 pl-3 text-sm" />;
}

export function HorariosDialog({
  open,
  onOpenChange,
  horarios,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  horarios: HorariosCfg;
  onSalvo: () => void;
}) {
  const [linhas, setLinhas] = useState<Linha[]>(montarLinhas(horarios));
  const [salvando, setSalvando] = useState(false);

  /* Ao abrir (ou chegar horario novo com o modal aberto), recomeca dos horarios salvos. */
  const [base, setBase] = useState({ open, horarios });
  if (base.open !== open || base.horarios !== horarios) {
    setBase({ open, horarios });
    if (open) setLinhas(montarLinhas(horarios));
  }

  function atualizar(dia: number, patch: Partial<Linha>) {
    setLinhas((atual) => atual.map((l) => (l.dia === dia ? { ...l, ...patch } : l)));
  }

  const erros = new Map(linhas.filter((l) => l.aberto).map((l) => [l.dia, erroTurnos(turnosDaLinha(l))] as const));
  const temErro = [...erros.values()].some(Boolean);

  async function salvar() {
    if (temErro) {
      toast.error("Corrija os horários destacados antes de salvar.");
      return;
    }
    setSalvando(true);
    try {
      const horariosJson: Record<string, { inicio: string; fim: string; turno2?: Turno }> = {};
      const diasAtivos: number[] = [];
      linhas.forEach((l) => {
        if (l.aberto) {
          horariosJson[l.dia] = l.turno2 ? { inicio: l.inicio, fim: l.fim, turno2: l.turno2 } : { inicio: l.inicio, fim: l.fim };
          diasAtivos.push(l.dia);
        }
      });
      const res = await fetch("/api/settings/salvar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          horarios_semana: JSON.stringify(horariosJson),
          dias_funcionamento: diasAtivos,
          horario_abertura: horarios.abertura,
          horario_fechamento: horarios.fechamento,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao salvar.");
        return;
      }
      toast.success("Horários salvos.");
      onSalvo();
      onOpenChange(false);
    } catch {
      toast.error("Erro ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Horário de funcionamento</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Sua loja irá abrir e fechar automaticamente de acordo com os horários definidos. Dias sem horário configurado ficam fechados. Você pode ter até 2 horários
          por dia, e um horário pode passar da meia-noite.
        </p>
        <div className="scrollbar-hidden max-h-[50vh] space-y-2 overflow-y-auto px-1">
          {linhas.map((l) => {
            const erro = erros.get(l.dia);
            return (
              <div key={l.dia} className={`flex items-start gap-2 rounded-xl border p-2.5 ${erro ? "border-destructive/50" : ""}`}>
                <div className="flex h-9 w-20 shrink-0 items-center text-sm font-medium">{DIAS_SEMANA_LONGO[l.dia]}</div>
                {l.aberto ? (
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <CampoHora value={l.inicio} onChange={(v) => atualizar(l.dia, { inicio: v })} />
                      <span className="text-xs text-muted-foreground">até</span>
                      <CampoHora value={l.fim} onChange={(v) => atualizar(l.dia, { fim: v })} />
                      <Button variant="ghost" size="icon" className="shrink-0" aria-label="Fechar o dia" onClick={() => atualizar(l.dia, { aberto: false, turno2: null })}>
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    {l.turno2 ? (
                      <div className="flex items-center gap-2">
                        <CampoHora value={l.turno2.inicio} onChange={(v) => atualizar(l.dia, { turno2: { ...l.turno2!, inicio: v } })} />
                        <span className="text-xs text-muted-foreground">até</span>
                        <CampoHora value={l.turno2.fim} onChange={(v) => atualizar(l.dia, { turno2: { ...l.turno2!, fim: v } })} />
                        <Button variant="ghost" size="icon" className="shrink-0" aria-label="Remover 2º horário" onClick={() => atualizar(l.dia, { turno2: null })}>
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => atualizar(l.dia, { turno2: sugestaoTurno2(l.fim) })}
                        className="flex w-fit cursor-pointer items-center gap-1 rounded-full px-1 text-xs font-medium text-primary hover:underline"
                      >
                        <Plus className="size-3.5" /> Adicionar 2º horário
                      </button>
                    )}
                    {erro ? (
                      <p className="px-1 text-xs text-destructive">{erro}</p>
                    ) : (
                      turnosDaLinha(l).some(viraDia) && (
                        <p className="flex items-center gap-1 px-1 text-xs text-muted-foreground">
                          <Moon className="size-3" /> Termina na madrugada do dia seguinte.
                        </p>
                      )
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => atualizar(l.dia, { aberto: true })}
                    className="h-9 flex-1 rounded-full border border-dashed px-3 text-left text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  >
                    Loja fechada — clique para definir horário
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <DialogFooter className="border-t-0 bg-transparent">
          <Button className="rounded-full" onClick={salvar} disabled={salvando || temErro}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
