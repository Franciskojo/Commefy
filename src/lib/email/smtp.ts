import "server-only";
import * as net from "node:net";
import * as tls from "node:tls";
import { randomUUID } from "node:crypto";

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  fromName?: string;
  /** Implicit TLS defaults to true on port 465, false otherwise (uses STARTTLS when advertised) */
  implicitTls?: boolean;
  /** Allow plain TCP without TLS upgrade (strictly for local mock SMTP unit tests) */
  allowInsecurePlainAuth?: boolean;
  timeoutMs?: number;
}

export interface SmtpMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function encodeMimeWord(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function wrapBase64(input: string): string {
  const b64 = Buffer.from(input, "utf8").toString("base64");
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join("\r\n");
}

function sanitizeEmailAddress(addr: string): string {
  return addr.replace(/[\r\n<>]/g, "").trim();
}

export function buildMimeMessage(params: {
  fromEmail: string;
  fromName?: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): { messageId: string; mime: string } {
  const cleanFrom = sanitizeEmailAddress(params.fromEmail);
  const cleanTo = sanitizeEmailAddress(params.to);
  const domain = cleanFrom.split("@")[1] || "commefy.store";
  const messageId = `<${randomUUID()}@${domain}>`;
  const boundary = `commefy_${randomUUID().replace(/-/g, "")}`;

  const fromHeader = params.fromName?.trim()
    ? `${encodeMimeWord(params.fromName.trim())} <${cleanFrom}>`
    : `<${cleanFrom}>`;

  const headers = [
    `From: ${fromHeader}`,
    `To: <${cleanTo}>`,
    `Subject: ${encodeMimeWord(params.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const body = [
    ...headers,
    "",
    `--${boundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    "",
    wrapBase64(params.text),
    "",
    `--${boundary}`,
    `Content-Type: text/html; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    "",
    wrapBase64(params.html),
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");

  // RFC 5321 Section 4.5.2 transparency (dot-stuffing)
  const stuffed = body
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");

  return { messageId, mime: stuffed };
}

class SmtpLineReader {
  private buffer = "";
  private pendingResolve: ((resp: { code: number; text: string }) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;
  private lines: string[] = [];
  private closedError: Error | null = null;

  constructor(private socket: net.Socket | tls.TLSSocket) {
    this.attach(socket);
  }

  attach(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.onData(chunk));
    socket.on("error", (err: Error) => this.fail(err));
    socket.on("close", () => this.fail(new Error("SMTP connection closed unexpectedly")));
  }

  detach() {
    this.socket.removeAllListeners("data");
    this.socket.removeAllListeners("error");
    this.socket.removeAllListeners("close");
  }

  private fail(err: Error) {
    this.closedError = err;
    if (this.pendingReject) {
      const rej = this.pendingReject;
      this.pendingResolve = null;
      this.pendingReject = null;
      rej(err);
    }
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    let idx: number;
    while ((idx = this.buffer.indexOf("\r\n")) !== -1) {
      const line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      this.lines.push(line);

      // Final line of an SMTP reply has `<3 digits><space>` (or just `<3 digits>` at EOL)
      if (/^\d{3}(?: |$)/.test(line)) {
        const code = parseInt(line.slice(0, 3), 10);
        const fullText = this.lines.join("\n");
        this.lines = [];
        if (this.pendingResolve) {
          const res = this.pendingResolve;
          this.pendingResolve = null;
          this.pendingReject = null;
          res({ code, text: fullText });
        }
      }
    }
  }

  readResponse(timeoutMs: number): Promise<{ code: number; text: string }> {
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingResolve = null;
        this.pendingReject = null;
        reject(new Error("SMTP response timed out"));
      }, timeoutMs);

      this.pendingResolve = (resp) => {
        clearTimeout(timer);
        resolve(resp);
      };
      this.pendingReject = (err) => {
        clearTimeout(timer);
        reject(err);
      };
    });
  }

  async command(cmd: string, expectedCodes: number[], timeoutMs: number): Promise<{ code: number; text: string }> {
    const waitPromise = this.readResponse(timeoutMs);
    this.socket.write(`${cmd}\r\n`);
    const resp = await waitPromise;
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP error (${resp.code}): ${resp.text}`);
    }
    return resp;
  }
}

export async function sendSmtpMail(
  config: SmtpConfig,
  msg: SmtpMessage,
): Promise<{ messageId: string }> {
  const timeoutMs = config.timeoutMs ?? 15_000;
  const useImplicitTls = config.implicitTls ?? config.port === 465;

  let socket: net.Socket | tls.TLSSocket = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SMTP connect timed out")), timeoutMs);

    if (useImplicitTls) {
      const s = tls.connect(
        {
          host: config.host,
          port: config.port,
          servername: config.host,
          family: 4,
        } as tls.ConnectionOptions,
        () => {
          clearTimeout(timer);
          resolve(s);
        },
      );
      s.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    } else {
      const s = net.connect({ host: config.host, port: config.port, family: 4 }, () => {
        clearTimeout(timer);
        resolve(s);
      });
      s.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    }
  });

  const reader = new SmtpLineReader(socket);

  try {
    // 1. Greeting
    const greeting = await reader.readResponse(timeoutMs);
    if (greeting.code !== 220) {
      throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.text}`);
    }

    // 2. EHLO
    const ehlo = await reader.command("EHLO commefy.app", [250], timeoutMs);

    // 3. Upgrade via STARTTLS if not using implicit TLS
    if (!useImplicitTls) {
      if (ehlo.text.toUpperCase().includes("STARTTLS")) {
        await reader.command("STARTTLS", [220], timeoutMs);
        reader.detach();

        socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("STARTTLS handshake timed out")), timeoutMs);
          const tlsSocket = tls.connect(
            {
              socket: socket as net.Socket,
              servername: config.host,
            },
            () => {
              clearTimeout(timer);
              resolve(tlsSocket);
            },
          );
          tlsSocket.once("error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

        reader.attach(socket);
        await reader.command("EHLO commefy.app", [250], timeoutMs);
      } else if (!config.allowInsecurePlainAuth) {
        throw new Error("SMTP server does not support STARTTLS; refusing to send credentials in cleartext");
      }
    }

    // 4. AUTH LOGIN
    await reader.command("AUTH LOGIN", [334], timeoutMs);
    await reader.command(Buffer.from(config.user, "utf8").toString("base64"), [334], timeoutMs);
    await reader.command(Buffer.from(config.pass, "utf8").toString("base64"), [235], timeoutMs);

    // 5. Envelope
    const cleanFrom = sanitizeEmailAddress(config.fromEmail);
    const cleanTo = sanitizeEmailAddress(msg.to);
    await reader.command(`MAIL FROM:<${cleanFrom}>`, [250], timeoutMs);
    await reader.command(`RCPT TO:<${cleanTo}>`, [250, 251], timeoutMs);

    // 6. DATA
    await reader.command("DATA", [354], timeoutMs);
    const { messageId, mime } = buildMimeMessage({
      fromEmail: cleanFrom,
      fromName: config.fromName,
      to: cleanTo,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });

    await reader.command(`${mime}\r\n.`, [250], timeoutMs);

    // 7. Polite QUIT
    try {
      await reader.command("QUIT", [221], 3000);
    } catch {
      // ignore post-delivery QUIT close
    }

    return { messageId };
  } finally {
    reader.detach();
    socket.destroy();
  }
}
