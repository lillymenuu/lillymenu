"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResumoIbptUf } from "@/db/queries/ibpt";

const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/* Tabela IBPT por UF: valor aproximado dos tributos no cupom (Lei 12.741/2012) do emissor proprio. */
export function SaIbpt({ resumoInicial, ufs }: { resumoInicial: ResumoIbptUf[]; ufs: string[] }) {
  const [resumo, setResumo] = useState(resumoInicial);
  const [uf, setUf] = useState(ufs[0] ?? "CE");
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoje = new Date().toISOString().slice(0, 10);

  async function importar(arquivo: File) {
    // O nome oficial ja traz a UF (TabelaIBPTaxCE26.1.A.csv) - usa ela se bater com uma das UFs atendidas.
    const ufArquivo = arquivo.name.match(/IBPTax([A-Z]{2})/i)?.[1]?.toUpperCase();
    const ufEnvio = ufArquivo && ufs.includes(ufArquivo) ? ufArquivo : uf;
    setEnviando(true);
    try {
      const form = new FormData();
      form.append("arquivo", arquivo);
      form.append("uf", ufEnvio);
      const resp = await fetch("/api/superadmin/ibpt", { method: "POST", body: form });
      const data = await resp.json();
      if (!data.ok) {
        toast.error(data.msg || "Erro ao importar a tabela.");
        return;
      }
      const novo: ResumoIbptUf = data.resumo;
      setResumo((atual) => [...atual.filter((r) => r.uf !== novo.uf), novo].sort((a, b) => a.uf.localeCompare(b.uf)));
      toast.success(`Tabela IBPT ${novo.uf} importada: ${novo.linhas.toLocaleString("pt-BR")} NCMs.`);
    } catch {
      toast.error("Falha de conexão ao importar a tabela.");
    } finally {
      setEnviando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-3 border-t pt-6">
      <div>
        <h2 className="font-medium">Tributos aproximados (tabela IBPT)</h2>
        <p className="text-sm text-muted-foreground">
          Valor aproximado dos tributos no cupom (Lei 12.741/2012), calculado pelo NCM de cada produto. Baixe o CSV da UF em deolhonoimposto.ibpt.org.br e importe aqui
          a cada nova versão (em geral, por semestre). A importação substitui a tabela inteira da UF.
        </p>
      </div>

      <div className="divide-y rounded-xl border">
        {ufs.map((u) => {
          const r = resumo.find((x) => x.uf === u);
          const vencida = r?.vigenciaFim ? r.vigenciaFim < hoje : false;
          return (
            <div key={u} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0 text-sm">
                <div className="font-medium">{u}</div>
                <div className={vencida ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                  {r
                    ? `Versão ${r.versao ?? "—"} · ${r.linhas.toLocaleString("pt-BR")} NCMs · vigência até ${dataBr(r.vigenciaFim)}${vencida ? " — vencida, importe a nova versão" : ""}`
                    : "Nenhuma tabela importada — o cupom sai sem o valor dos tributos"}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={enviando}
                onClick={() => {
                  setUf(u);
                  inputRef.current?.click();
                }}
              >
                <Upload size={14} /> {enviando && uf === u ? "Importando…" : r ? "Atualizar" : "Importar CSV"}
              </Button>
            </div>
          );
        })}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          if (arquivo) importar(arquivo);
        }}
      />
    </div>
  );
}
