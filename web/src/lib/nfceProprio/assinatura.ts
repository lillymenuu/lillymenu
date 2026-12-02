import "server-only";
import { createHash, createSign } from "crypto";
import type { CertificadoA1 } from "@/lib/nfceProprio/certificado";

/*
 * Assinatura XMLDSig enveloped (padrao NF-e: C14N 2001, RSA-SHA1, digest SHA1) sem
 * parser DOM. Funciona porque o XML e gerado por nos mesmos ja na forma canonica:
 *  - sem espacos/quebras entre tags, sem declaracao XML dentro do elemento assinado;
 *  - atributos em ordem canonica (namespace primeiro, depois alfabetica: Id antes de versao);
 *  - sem elemento vazio (C14N expande <a/> pra <a></a>; geramos ja expandido);
 *  - texto escapado so com &amp; &lt; &gt; (ver esc() em xml.ts).
 * O elemento assinado (infNFe/infEvento) e passado JA com o xmlns da NF-e declarado,
 * que e exatamente o que o C14N produz ao extrair o elemento do documento (namespace
 * herdado do pai <NFe>/<evento>).
 */

const NS_DSIG = "http://www.w3.org/2000/09/xmldsig#";

/** Assina `elemento` (forma canonica, com xmlns) cujo atributo Id e `id`. Devolve o bloco <Signature>. */
export function assinar(elemento: string, id: string, cert: CertificadoA1): string {
  const digest = createHash("sha1").update(elemento, "utf8").digest("base64");

  const signedInfoCorpo =
    `<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="${NS_DSIG}rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}">` +
    `<Transforms><Transform Algorithm="${NS_DSIG}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>` +
    `<DigestMethod Algorithm="${NS_DSIG}sha1"></DigestMethod><DigestValue>${digest}</DigestValue>` +
    `</Reference>`;

  // Canonico (pra assinar) declara o xmlns no proprio SignedInfo, herdado de <Signature>.
  const signedInfoCanonico = `<SignedInfo xmlns="${NS_DSIG}">${signedInfoCorpo}</SignedInfo>`;
  const assinatura = createSign("RSA-SHA1").update(signedInfoCanonico, "utf8").sign(cert.chavePrivadaPem, "base64");

  return (
    `<Signature xmlns="${NS_DSIG}"><SignedInfo>${signedInfoCorpo}</SignedInfo>` +
    `<SignatureValue>${assinatura}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${cert.certificadoBase64}</X509Certificate></X509Data></KeyInfo></Signature>`
  );
}
