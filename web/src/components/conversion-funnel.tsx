"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Lightbulb, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { FunilConversaoResultado } from "@/db/queries/funilConversao";

const CORES = ["#9c5523", "#b8703c", "#d18f5e", "#e8b587"];
const PERIODOS = [7, 15, 30, 90] as const;

/* O que fazer quando a maior perda acontece antes de cada etapa (indice = etapa que perdeu gente). */
const DICAS: Record<number, string> = {
  1: "Muita gente entra e sai sem abrir nenhum item. Fotos atraentes, destaques e promoções no topo do cardápio ajudam a prender a atenção.",
  2: "As pessoas olham os itens mas não colocam no carrinho. Revise preços, descrições e fotos dos produtos mais vistos.",
  3: "Muitos carrinhos abandonados. Confira taxa de entrega, pedido mínimo e formas de pagamento — e se o checkout está simples.",
};

const reduzMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Numero que "conta" ate o valor novo quando ele muda. */
function useContagem(alvo: number, duracao = 700): number {
  const [valor, setValor] = useState(alvo);
  const atual = useRef(alvo);
  useEffect(() => {
    const inicio = atual.current;
    if (inicio === alvo || reduzMovimento()) {
      atual.current = alvo;
      setValor(alvo);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - t0) / duracao);
      const v = Math.round(inicio + (alvo - inicio) * (1 - Math.pow(1 - p, 3)));
      atual.current = v;
      setValor(v);
      if (p < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo, duracao]);
  return valor;
}

function Numero({ valor, sufixo = "" }: { valor: number; sufixo?: string }) {
  const v = useContagem(valor);
  return (
    <>
      {v.toLocaleString("pt-BR")}
      {sufixo}
    </>
  );
}

/* Onda que desce do nivel da etapa anterior ate o nivel desta — a altura que "cai" e a perda. */
function StageWave({ pctInicio, pctFim, color, ativo }: { pctInicio: number; pctFim: number; color: string; ativo: boolean }) {
  const w = 200;
  const h = 72;
  const nivel = (pct: number) => h - 6 - (Math.max(0, Math.min(100, pct)) / 100) * (h - 18);
  const startY = nivel(pctInicio);
  const endY = nivel(pctFim);
  const linePath = `M0,${startY} C${w * 0.35},${startY} ${w * 0.65},${endY} ${w},${endY}`;
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  const gradId = `funil-wave-${color.replace("#", "")}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={ativo ? 0.7 : 0.45} />
          <stop offset="100%" stopColor={color} stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} className="transition-[d] duration-700 ease-out motion-reduce:transition-none" />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={ativo ? 3.5 : 2.5}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className="transition-[d,stroke-width] duration-700 ease-out motion-reduce:transition-none"
      />
    </svg>
  );
}

export function ConversionFunnel({ inicial }: { inicial: FunilConversaoResultado }) {
  const [funil, setFunil] = useState(inicial);
  const [dias, setDias] = useState(inicial.dias);
  const [carregando, setCarregando] = useState(false);
  const [ativa, setAtiva] = useState<number | null>(null);
  const requisicao = useRef(0);

  async function trocarPeriodo(novo: number) {
    if (novo === dias) return;
    setDias(novo);
    const id = ++requisicao.current;
    setCarregando(true);
    try {
      const res = await fetch(`/api/dashboard-funil?dias=${novo}`, { cache: "no-store" });
      const data = await res.json();
      if (id === requisicao.current && data?.ok) setFunil(data.funil);
    } catch {
      /* mantem o periodo anterior na tela */
    } finally {
      if (id === requisicao.current) setCarregando(false);
    }
  }

  const etapas = [
    { label: "Visitas", valor: funil.visitas, pct: 100, desc: "acessos na sua loja" },
    { label: "Visualizações de itens", valor: funil.views, pct: funil.pctViews, desc: "pessoas visualizaram algum item" },
    { label: "Carrinho", valor: funil.carrinhos, pct: funil.pctCarrinhos, desc: "pessoas adicionaram algum item" },
    { label: "Pedidos", valor: funil.pedidos, pct: funil.pctPedidos, desc: "pessoas realizaram o pedido" },
  ];

  // Passagem de uma etapa pra proxima: quantas pessoas seguiram e quantas sairam.
  const passagens = etapas.slice(1).map((e, i) => {
    const anterior = etapas[i].valor;
    const perdidos = Math.max(0, anterior - e.valor);
    return { seguiram: anterior > 0 ? Math.round((e.valor / anterior) * 100) : 0, perdidos, pctPerda: anterior > 0 ? Math.round((perdidos / anterior) * 100) : 0 };
  });
  const maiorPerda = passagens.reduce<number | null>((m, p, i) => (p.perdidos > 0 && (m === null || p.pctPerda > passagens[m].pctPerda) ? i : m), null);
  const semDados = funil.visitas === 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Funil de conversão</h2>
          <div role="tablist" aria-label="Período do funil" className="inline-flex rounded-full border bg-muted/40 p-0.5">
            {PERIODOS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={dias === p}
                onClick={() => trocarPeriodo(p)}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-medium tabular-nums transition-colors",
                  dias === p ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {p} dias
              </button>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-right">
          {carregando && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
          <div>
            <div className="text-2xl leading-none font-bold tabular-nums text-primary">
              <Numero valor={funil.conversao} sufixo="%" />
            </div>
            <div className="mt-1 text-[11px] leading-tight text-muted-foreground">
              taxa de conversão
              <br />
              nos últimos {funil.dias} dias
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className={cn("space-y-3 transition-opacity", carregando && "opacity-60")}>
        {semDados ? (
          <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
            Nenhuma visita na loja nos últimos {funil.dias} dias.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {etapas.map((e, i) => {
                const passagem = i > 0 ? passagens[i - 1] : null;
                const destacada = ativa === i;
                const gargalo = maiorPerda !== null && maiorPerda === i - 1;
                return (
                  <button
                    key={e.label}
                    type="button"
                    onMouseEnter={() => setAtiva(i)}
                    onMouseLeave={() => setAtiva(null)}
                    onFocus={() => setAtiva(i)}
                    onBlur={() => setAtiva(null)}
                    className={cn(
                      "relative flex cursor-default flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 outline-none",
                      "hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary/40",
                      ativa !== null && !destacada && "opacity-60",
                      gargalo && "border-destructive/40"
                    )}
                  >
                    <div className="p-4 pb-2">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">{e.label}</span>
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-primary">
                          <Numero valor={e.pct} sufixo="%" />
                        </span>
                      </div>
                      <p className="text-sm leading-snug text-foreground">
                        <span className="text-lg font-semibold tabular-nums">
                          <Numero valor={e.valor} />
                        </span>{" "}
                        {e.desc}
                      </p>
                      {/* Passagem da etapa anterior: aparece no hover/foco, ou sempre no gargalo */}
                      <div className={cn("mt-1.5 min-h-4 text-[11px] leading-4 transition-opacity", passagem && (destacada || gargalo) ? "opacity-100" : "opacity-0")}>
                        {passagem && (
                          <span className={gargalo ? "font-medium text-destructive" : "text-muted-foreground"}>
                            {passagem.seguiram}% de {etapas[i - 1].label.toLowerCase()} · {passagem.perdidos.toLocaleString("pt-BR")} saíram
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-auto h-20">
                      <StageWave pctInicio={i === 0 ? 100 : etapas[i - 1].pct} pctFim={e.pct} color={CORES[i]} ativo={destacada} />
                    </div>
                  </button>
                );
              })}
            </div>

            {maiorPerda !== null && (
              <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
                <Lightbulb size={16} className="mt-0.5 shrink-0 text-primary" />
                <div className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-1 font-medium">
                    Maior perda: {etapas[maiorPerda].label}
                    <ArrowRight size={13} className="text-muted-foreground" />
                    {etapas[maiorPerda + 1].label}
                    <span className="font-normal text-destructive">
                      ({passagens[maiorPerda].pctPerda}% saíram · {passagens[maiorPerda].perdidos.toLocaleString("pt-BR")}{" "}
                      {passagens[maiorPerda].perdidos === 1 ? "pessoa" : "pessoas"})
                    </span>
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{DICAS[maiorPerda + 1]}</p>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
