import "server-only";
import https from "https";
import { rootCertificates } from "tls";
import { ICP_BRASIL_RAIZ_V10 } from "@/lib/nfceProprio/icpBrasil";
import { enderecoServico, type Ambiente, type Servico } from "@/lib/nfceProprio/webservices";
import type { CertificadoA1 } from "@/lib/nfceProprio/certificado";

/*
 * Chamada SOAP 1.2 aos webservices da SEFAZ. Autenticacao e por TLS mutuo: o
 * certificado A1 da loja vai como certificado de cliente. O servidor da SVRS usa
 * certificado ICP-Brasil, por isso a raiz v10 entra na lista de CAs confiaveis
 * (junto com as do Node, pra nao quebrar UFs que usam CA comercial).
 */

const CAS = [...rootCertificates, ICP_BRASIL_RAIZ_V10];
const TIMEOUT_MS = 25_000;

/** timeout: a SEFAZ nao respondeu a tempo; http: respondeu com erro HTTP (sem o campo = nao conectou). */
export type RespostaSoap = { ok: true; xml: string } | { ok: false; erro: string; timeout?: boolean; http?: number };

export async function chamarSefaz(uf: string, ambiente: Ambiente, servico: Servico, corpoXml: string, cert: CertificadoA1, timeoutMs = TIMEOUT_MS): Promise<RespostaSoap> {
  const ws = enderecoServico(uf, ambiente, servico);
  const envelope =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body><nfeDadosMsg xmlns="${ws.namespace}">${corpoXml}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
  const corpo = Buffer.from(envelope, "utf8");

  return new Promise((resolve) => {
    const req = https.request(
      ws.url,
      {
        method: "POST",
        key: cert.chavePrivadaPem,
        cert: cert.certificadoPem,
        ca: CAS,
        headers: {
          "Content-Type": `application/soap+xml; charset=utf-8; action="${ws.namespace}/${ws.metodo}"`,
          "Content-Length": corpo.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const partes: Buffer[] = [];
        res.on("data", (c: Buffer) => partes.push(c));
        res.on("end", () => {
          const xml = Buffer.concat(partes).toString("utf8");
          if ((res.statusCode ?? 0) >= 400) {
            const fault = xml.match(/<(?:\w+:)?Text[^>]*>([\s\S]*?)<\/(?:\w+:)?Text>/)?.[1];
            resolve({ ok: false, erro: `SEFAZ respondeu HTTP ${res.statusCode}${fault ? `: ${fault}` : ""}.`, http: res.statusCode });
            return;
          }
          resolve({ ok: true, xml });
        });
      }
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", (e: NodeJS.ErrnoException) => {
      const timeout = e.code === "ETIMEDOUT" || e.code === "ECONNRESET";
      resolve({ ok: false, erro: timeout ? "A SEFAZ não respondeu a tempo." : `Falha de conexão com a SEFAZ (${e.code ?? e.message}).`, timeout });
    });
    req.end(corpo);
  });
}

/** Conteudo de uma tag simples (primeira ocorrencia), ignorando prefixo de namespace. */
export function tag(xml: string, nome: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`));
  return m ? m[1] : null;
}

/** Elemento inteiro (com as tags de abertura/fechamento). */
export function elemento(xml: string, nome: string): string | null {
  const m = xml.match(new RegExp(`<${nome}(?:\\s[^>]*)?>[\\s\\S]*?</${nome}>`));
  return m ? m[0] : null;
}
