/*
 * Endereco de entrega do pedido (pedidos.endereco_entrega) e um texto so, em dois formatos:
 * - PDV:  "Rua X, 123 | Bairro: Y | Cidade: Z/UF | CEP: 00000-000 | Complemento: W"
 * - Loja: "Rua X, 123, Complemento, Bairro, Cidade/UF, CEP 00000000" (complemento opcional)
 * Pode ainda trazer " | Agendamento: ..." no fim. Aqui separa em campos (modal "Editar endereço")
 * e remonta sempre no formato do PDV, que os leitores (card, impressao, detalhe) ja entendem.
 */

export type EnderecoCampos = { cep: string; rua: string; numero: string; bairro: string; cidade: string; uf: string; complemento: string };

export const ENDERECO_CAMPOS_VAZIO: EnderecoCampos = { cep: "", rua: "", numero: "", bairro: "", cidade: "", uf: "", complemento: "" };

const RE_AGENDAMENTO = /\s*\|?\s*Agendamento:.*$/i;

/** Trecho " | Agendamento: ..." do fim do endereco (vazio se nao houver). */
export function sufixoAgendamento(texto: string): string {
  const m = String(texto || "").match(/\s*\|\s*Agendamento:.*$/i);
  return m ? m[0] : "";
}

function separarRuaNumero(ruaNumero: string): { rua: string; numero: string } {
  const m = ruaNumero.match(/^(.*?),\s*([^,]+)$/);
  return m ? { rua: m[1].trim(), numero: m[2].trim() } : { rua: ruaNumero.trim(), numero: "" };
}

function separarCidadeUf(cidade: string): { cidade: string; uf: string } {
  const m = cidade.match(/^(.*)\/\s*([A-Za-z]{2})$/);
  return m ? { cidade: m[1].trim(), uf: m[2].toUpperCase() } : { cidade: cidade.trim(), uf: "" };
}

export function parseEnderecoPedido(texto: string | null | undefined): EnderecoCampos {
  const r = { ...ENDERECO_CAMPOS_VAZIO };
  const limpo = String(texto || "").replace(RE_AGENDAMENTO, "").trim();
  if (!limpo) return r;

  if (limpo.includes("|")) {
    limpo
      .split("|")
      .map((p) => p.trim())
      .filter(Boolean)
      .forEach((parte, i) => {
        const m = parte.match(/^(bairro|cidade|cep|complemento):\s*(.*)$/i);
        if (!m) {
          if (i === 0) Object.assign(r, separarRuaNumero(parte));
          return;
        }
        const valor = m[2].trim();
        const chave = m[1].toLowerCase();
        if (chave === "bairro") r.bairro = valor;
        else if (chave === "cidade") Object.assign(r, separarCidadeUf(valor));
        else if (chave === "cep") r.cep = valor.replace(/\D/g, "");
        else r.complemento = valor;
      });
    return r;
  }

  let restante = limpo;
  const cep = restante.match(/,?\s*CEP\s+([\d.\-]+)\s*$/i);
  if (cep) {
    r.cep = cep[1].replace(/\D/g, "");
    restante = restante.slice(0, cep.index);
  }
  const cidade = restante.match(/,\s*([^,]+\/[A-Za-z]{2})\s*$/);
  if (cidade) {
    Object.assign(r, separarCidadeUf(cidade[1]));
    restante = restante.slice(0, cidade.index);
  }
  const partes = restante.split(",").map((p) => p.trim()).filter(Boolean);
  r.rua = partes.shift() ?? "";
  if (partes.length && /^\d+[A-Za-z]?$|^s\/?n$/i.test(partes[0])) r.numero = partes.shift() ?? "";
  if (partes.length >= 2) {
    r.bairro = partes.pop() ?? "";
    r.complemento = partes.join(", ");
  } else if (partes.length === 1) {
    r.bairro = partes[0];
  }
  return r;
}

export function montarEnderecoPedido(e: EnderecoCampos): string {
  const cep = e.cep.replace(/\D/g, "");
  const partes: string[] = [];
  const rua = e.rua.trim();
  if (rua) partes.push(e.numero.trim() ? `${rua}, ${e.numero.trim()}` : rua);
  if (e.bairro.trim()) partes.push(`Bairro: ${e.bairro.trim()}`);
  if (e.cidade.trim()) partes.push(`Cidade: ${e.cidade.trim()}${e.uf.trim() ? `/${e.uf.trim().toUpperCase()}` : ""}`);
  if (cep) partes.push(`CEP: ${cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep}`);
  if (e.complemento.trim()) partes.push(`Complemento: ${e.complemento.trim()}`);
  return partes.join(" | ");
}

/** Campos obrigatorios faltando (rua, numero, bairro, cidade, UF), ou null se ok. */
export function erroEnderecoCampos(e: EnderecoCampos): string | null {
  if (!e.rua.trim() || !e.numero.trim() || !e.bairro.trim() || !e.cidade.trim() || !e.uf.trim()) return "Preencha rua, número, bairro, cidade e UF.";
  if (!/^[A-Za-z]{2}$/.test(e.uf.trim())) return "UF deve ter 2 letras.";
  const cep = e.cep.replace(/\D/g, "");
  if (cep && cep.length !== 8) return "CEP deve ter 8 dígitos.";
  return null;
}
