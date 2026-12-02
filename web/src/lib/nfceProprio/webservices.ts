import "server-only";

/*
 * Enderecos da NFC-e (modelo 65) por UF. Por enquanto so o Ceara: desde 01/07/2025 a
 * SEFAZ-CE nao autoriza mais NFC-e nos proprios servidores — a autorizacao e feita
 * pela SVRS (SEFAZ Virtual do RS). O QR Code e a consulta por chave continuam em
 * dominios da SEFAZ-CE. Pra liberar outra UF: adicionar a entrada aqui (cUF, hosts,
 * URLs de consulta) e conferir em homologacao.
 */

export type Ambiente = 1 | 2; // 1 = producao, 2 = homologacao (tpAmb do XML)

export type Servico = "autorizacao" | "statusServico" | "consultaProtocolo" | "recepcaoEvento" | "inutilizacao";

type ConfigServico = { caminho: string; namespace: string; metodo: string };

const SERVICOS_SVRS: Record<Servico, ConfigServico> = {
  autorizacao: { caminho: "/ws/NfeAutorizacao/NFeAutorizacao4.asmx", namespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4", metodo: "nfeAutorizacaoLote" },
  statusServico: { caminho: "/ws/NfeStatusServico/NfeStatusServico4.asmx", namespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4", metodo: "nfeStatusServicoNF" },
  consultaProtocolo: { caminho: "/ws/NfeConsulta/NfeConsulta4.asmx", namespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4", metodo: "nfeConsultaNF" },
  recepcaoEvento: { caminho: "/ws/recepcaoevento/recepcaoevento4.asmx", namespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4", metodo: "nfeRecepcaoEvento" },
  inutilizacao: { caminho: "/ws/nfeinutilizacao/nfeinutilizacao4.asmx", namespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeInutilizacao4", metodo: "nfeInutilizacaoNF" },
};

type ConfigUf = {
  cUF: string;
  hostProducao: string;
  hostHomologacao: string;
  qrCodeProducao: string;
  qrCodeHomologacao: string;
  /** Vai em <urlChave> e impresso no DANFE ("Consulte pela chave de acesso em ..."). */
  urlChaveProducao: string;
  urlChaveHomologacao: string;
  /** Fuso fixo do dhEmi (UFs sem horario de verao). */
  offset: string;
};

const UFS: Record<string, ConfigUf> = {
  CE: {
    cUF: "23",
    hostProducao: "https://nfce.svrs.rs.gov.br",
    hostHomologacao: "https://nfce-homologacao.svrs.rs.gov.br",
    qrCodeProducao: "http://nfce.sefaz.ce.gov.br/pages/ShowNFCe.html",
    qrCodeHomologacao: "http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html",
    urlChaveProducao: "www.sefaz.ce.gov.br/nfce/consulta",
    urlChaveHomologacao: "www.sefaz.ce.gov.br/nfce/consulta",
    offset: "-03:00",
  },
};

export const UFS_SUPORTADAS = Object.keys(UFS);

export function configUf(uf: string): ConfigUf {
  const cfg = UFS[uf.toUpperCase()];
  if (!cfg) throw new Error(`O emissor próprio ainda não atende a UF ${uf || "(vazia)"} — por enquanto só ${UFS_SUPORTADAS.join(", ")}.`);
  return cfg;
}

export function enderecoServico(uf: string, ambiente: Ambiente, servico: Servico): ConfigServico & { url: string } {
  const cfg = configUf(uf);
  const s = SERVICOS_SVRS[servico];
  return { ...s, url: (ambiente === 1 ? cfg.hostProducao : cfg.hostHomologacao) + s.caminho };
}
