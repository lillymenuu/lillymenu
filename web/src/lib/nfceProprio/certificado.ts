import "server-only";
import forge from "node-forge";

/*
 * Leitura do certificado A1 (.pfx/.p12). O Node nao tem parser de PKCS#12 que devolva
 * a chave privada (precisamos dela em PEM pra assinar o XML), e o `pfx` do modulo tls
 * falha com arquivos que usam cifra legada (RC2-40/3DES, comum em A1 de certificadoras
 * brasileiras) no OpenSSL 3 — por isso tudo passa pelo node-forge, e tanto a assinatura
 * quanto o mTLS com a SEFAZ usam a chave/certificado em PEM.
 */

export type CertificadoA1 = {
  chavePrivadaPem: string;
  certificadoPem: string;
  /** Certificado em DER base64 sem quebras — vai dentro de <X509Certificate> na assinatura. */
  certificadoBase64: string;
  cnpj: string | null;
  titular: string;
  validoDe: Date;
  validoAte: Date;
};

export function lerCertificadoA1(pfx: Buffer, senha: string): CertificadoA1 {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(pfx.toString("binary")));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, senha);
  } catch {
    throw new Error("Não foi possível abrir o certificado — confira se o arquivo é .pfx/.p12 e se a senha está correta.");
  }

  const bagsChave = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const chave = bagsChave.find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!chave) throw new Error("O arquivo do certificado não contém a chave privada.");

  // O .pfx costuma trazer a cadeia inteira (AC raiz/intermediarias) — o certificado da
  // empresa e o unico cuja chave publica bate com a chave privada.
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter((c): c is forge.pki.Certificate => Boolean(c));
  const cert = certs.find((c) => {
    const pub = c.publicKey as forge.pki.rsa.PublicKey;
    return pub.n?.equals(chave.n) && pub.e?.equals(chave.e);
  });
  if (!cert) throw new Error("O arquivo do certificado não contém o certificado da empresa.");

  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const cn = String(cert.subject.getField("CN")?.value ?? "");
  // e-CNPJ ICP-Brasil: CN = "RAZAO SOCIAL:12345678000199".
  const cnpj = cn.match(/:(\d{14})$/)?.[1] ?? cn.match(/\d{14}/)?.[0] ?? null;

  return {
    chavePrivadaPem: forge.pki.privateKeyToPem(chave),
    certificadoPem: forge.pki.certificateToPem(cert),
    certificadoBase64: Buffer.from(der, "binary").toString("base64"),
    cnpj,
    titular: cn.replace(/:\d{14}$/, ""),
    validoDe: cert.validity.notBefore,
    validoAte: cert.validity.notAfter,
  };
}
