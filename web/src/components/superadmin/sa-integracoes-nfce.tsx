"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";
import type { LojaEmissorProprio } from "@/db/queries/nfce";
import type { ResumoIbptUf } from "@/db/queries/ibpt";
import { SaIbpt } from "./sa-ibpt";

type ProvedorNfce = "plugnotas" | "focusnfe";

type StatusCredenciais = Record<ProvedorNfce | "proprio", { label: string; ok: boolean }[]>;

const STATUS_FISCAL: Record<string, string> = { ativo: "Emitindo", pendente: "Cadastro pendente", erro: "Cadastro com erro" };

const PROVEDORES: { id: ProvedorNfce; nome: string; descricao: string; docs: string }[] = [
  { id: "plugnotas", nome: "PlugNotas", descricao: "Conta única da Lilly Menu; cada loja é cadastrada lá como \"empresa\". Emissão assíncrona (webhook/consulta).", docs: "docs.plugnotas.com.br" },
  { id: "focusnfe", nome: "Focus NFe", descricao: "Cada loja ganha seu próprio token ao ser cadastrada. Emissão síncrona — status final já vem na resposta.", docs: "doc.focusnfe.com.br" },
];

export function SaIntegracoesNfce({
  provedorInicial,
  credenciais,
  lojasProprio,
  ufsProprio,
  ibpt,
}: {
  provedorInicial: ProvedorNfce;
  credenciais: StatusCredenciais;
  lojasProprio: LojaEmissorProprio[];
  ufsProprio: string[];
  ibpt: ResumoIbptUf[];
}) {
  const [provedorAtivo, setProvedorAtivo] = useState(provedorInicial);
  const [salvando, setSalvando] = useState<ProvedorNfce | null>(null);
  const [lojas, setLojas] = useState(lojasProprio);
  const [salvandoLoja, setSalvandoLoja] = useState<number | null>(null);

  async function alternarEmissorProprio(loja: LojaEmissorProprio, ativo: boolean) {
    setSalvandoLoja(loja.id);
    try {
      const resp = await fetch("/api/superadmin/integracoes-nfce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId: loja.id, emissorProprio: ativo }),
      });
      const data = await resp.json();
      if (!data.ok) {
        toast.error(data.msg || "Erro ao alterar a loja.");
        return;
      }
      setLojas((atual) => atual.map((l) => (l.id === loja.id ? { ...l, ativo, statusFiscal: l.statusFiscal ? "pendente" : null } : l)));
      toast.success(ativo ? `${loja.nome} passa a emitir pelo emissor próprio — a loja precisa reenviar o certificado e salvar os dados fiscais.` : `${loja.nome} voltou para o provedor global.`);
    } catch {
      toast.error("Falha de conexão ao alterar a loja.");
    } finally {
      setSalvandoLoja(null);
    }
  }

  async function alternarSimulacao(loja: LojaEmissorProprio, ligado: boolean) {
    setSalvandoLoja(loja.id);
    try {
      const resp = await fetch("/api/superadmin/integracoes-nfce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId: loja.id, simularSefazFora: ligado }),
      });
      const data = await resp.json();
      if (!data.ok) {
        toast.error(data.msg || "Erro ao alterar o teste.");
        return;
      }
      setLojas((atual) => atual.map((l) => (l.id === loja.id ? { ...l, simularSefazFora: ligado } : l)));
      toast.success(
        ligado
          ? `${loja.nome}: SEFAZ simulada fora do ar. As NFC-e saem em contingência até você desligar.`
          : `${loja.nome}: simulação desligada. As notas em contingência são transmitidas na próxima tentativa.`
      );
    } catch {
      toast.error("Falha de conexão ao alterar o teste.");
    } finally {
      setSalvandoLoja(null);
    }
  }

  async function ativar(provedor: ProvedorNfce) {
    if (provedor === provedorAtivo) return;
    setSalvando(provedor);
    try {
      const resp = await fetch("/api/superadmin/integracoes-nfce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provedor }),
      });
      const data = await resp.json();
      if (!data.ok) {
        toast.error(data.msg || "Erro ao trocar o provedor.");
        return;
      }
      setProvedorAtivo(provedor);
      toast.success(`${PROVEDORES.find((p) => p.id === provedor)?.nome} agora é o provedor ativo de NFCe.`);
    } catch {
      toast.error("Falha de conexão ao trocar o provedor.");
    } finally {
      setSalvando(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-lg font-semibold">Integração NFCe</h1>
        <p className="text-sm text-muted-foreground">
          Escolha qual provedor emite as NFC-e do sistema. A troca vale pra todas as lojas de uma vez — notas já emitidas no provedor anterior continuam acessíveis, mas ações
          novas (como cancelar) passam a depender do provedor ativo.
        </p>
      </div>

      <div className="space-y-3">
        {PROVEDORES.map((provedor) => {
          const ativo = provedorAtivo === provedor.id;
          const cred = credenciais[provedor.id];
          return (
            <div key={provedor.id} className={cn("rounded-xl border p-5 transition-colors", ativo && "border-primary bg-primary/5")}>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <h2 className="font-medium">{provedor.nome}</h2>
                    {ativo && (
                      <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        <CheckCircle2 size={12} /> Ativo
                      </span>
                    )}
                  </div>
                  <p className="max-w-md text-sm text-muted-foreground">{provedor.descricao}</p>
                  <div className="flex flex-wrap gap-4 pt-1 text-xs">
                    {cred.map((c) => (
                      <span key={c.label} className={c.ok ? "text-foreground" : "text-muted-foreground"}>
                        {c.ok ? "✓" : "✗"} {c.label} {c.ok ? "configurado" : "ausente"}
                      </span>
                    ))}
                  </div>
                </div>
                <Button
                  variant={ativo ? "outline" : "default"}
                  size="sm"
                  disabled={ativo || salvando !== null}
                  onClick={() => ativar(provedor.id)}
                >
                  {salvando === provedor.id ? "Ativando…" : ativo ? "Em uso" : "Ativar"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-3 border-t pt-6">
        <div>
          <h2 className="font-medium">Emissor próprio (direto na SEFAZ)</h2>
          <p className="text-sm text-muted-foreground">
            Emite sem intermediário, ligado loja por loja — a loja ligada aqui ignora o provedor global acima. Atende por enquanto: {ufsProprio.join(", ")}. Ao ligar,
            a loja precisa reenviar o certificado A1 e salvar os dados fiscais em NFC-e (comece em homologação).
          </p>
          <div className="flex flex-wrap gap-4 pt-2 text-xs">
            {credenciais.proprio.map((c) => (
              <span key={c.label} className={c.ok ? "text-foreground" : "text-muted-foreground"}>
                {c.ok ? "✓" : "✗"} {c.label} {c.ok ? "configurado" : "ausente"}
              </span>
            ))}
          </div>
        </div>

        {lojas.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">Nenhuma loja cadastrada em {ufsProprio.join(", ")}.</p>
        ) : (
          <div className="divide-y rounded-xl border">
            {lojas.map((loja) => (
              <div key={loja.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{loja.nome}</div>
                    <div className="text-xs text-muted-foreground">
                      #{loja.id} · {loja.uf || "UF não informada"}
                      {loja.ativo && ` · ${loja.statusFiscal ? STATUS_FISCAL[loja.statusFiscal] : "Sem dados fiscais"}`}
                      {loja.ativo && loja.statusFiscal && ` · ${loja.producao ? "Produção" : "Homologação"}`}
                    </div>
                  </div>
                  <Switch checked={loja.ativo} disabled={salvandoLoja !== null} onCheckedChange={(v) => alternarEmissorProprio(loja, v)} aria-label={`Emissor próprio para ${loja.nome}`} />
                </div>
                {/* Teste da contingencia: so em homologacao (em producao a config e ignorada no emissor). */}
                {loja.ativo && (
                  <div className="mt-2 flex items-center justify-between gap-4 rounded-lg bg-muted/50 px-3 py-2">
                    <div className="min-w-0 text-xs">
                      <div className="font-medium">Simular SEFAZ fora do ar</div>
                      <div className="text-muted-foreground">
                        {loja.producao
                          ? "Disponível só em homologação."
                          : loja.simularSefazFora
                            ? "Ligado: as NFC-e saem em contingência e não são transmitidas até desligar."
                            : "Teste da contingência: as NFC-e saem em contingência enquanto estiver ligado."}
                      </div>
                    </div>
                    <Switch
                      checked={loja.simularSefazFora && !loja.producao}
                      disabled={salvandoLoja !== null || (loja.producao && !loja.simularSefazFora)}
                      onCheckedChange={(v) => alternarSimulacao(loja, v)}
                      aria-label={`Simular SEFAZ fora do ar para ${loja.nome}`}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <SaIbpt resumoInicial={ibpt} ufs={ufsProprio} />

      <p className="text-xs text-muted-foreground">
        Os tokens mestre de cada provedor ficam nas variáveis de ambiente (<code className="rounded bg-muted px-1 py-0.5">.env.local</code>), não são editáveis por aqui.
      </p>
    </div>
  );
}
