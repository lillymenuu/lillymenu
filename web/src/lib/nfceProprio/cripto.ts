import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/*
 * Cifra simetrica (AES-256-GCM) do certificado A1 e da senha dele, guardados em
 * certificados_fiscais pelo emissor proprio de NFC-e. A chave NUNCA fica no banco:
 * vem da env NFCE_CERT_KEY (qualquer texto longo e aleatorio; e derivado pra 32
 * bytes com SHA-256). Trocar a env invalida todos os certificados ja salvos — as
 * lojas teriam que reenviar o arquivo.
 *
 * Formato gravado: "v1:" + base64(iv[12] + tag[16] + dados cifrados).
 */

const PREFIXO = "v1:";

function chave(): Buffer {
  const segredo = (process.env.NFCE_CERT_KEY ?? "").trim();
  if (segredo.length < 32) throw new Error("NFCE_CERT_KEY ausente ou curta demais (mínimo 32 caracteres).");
  return createHash("sha256").update(segredo).digest();
}

export function chaveCertificadoConfigurada(): boolean {
  return (process.env.NFCE_CERT_KEY ?? "").trim().length >= 32;
}

export function cifrar(dados: Buffer | string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", chave(), iv);
  const cifrado = Buffer.concat([cipher.update(typeof dados === "string" ? Buffer.from(dados, "utf8") : dados), cipher.final()]);
  return PREFIXO + Buffer.concat([iv, cipher.getAuthTag(), cifrado]).toString("base64");
}

export function decifrar(texto: string): Buffer {
  if (!texto.startsWith(PREFIXO)) throw new Error("Formato de dado cifrado desconhecido.");
  const bruto = Buffer.from(texto.slice(PREFIXO.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", chave(), bruto.subarray(0, 12));
  decipher.setAuthTag(bruto.subarray(12, 28));
  return Buffer.concat([decipher.update(bruto.subarray(28)), decipher.final()]);
}
