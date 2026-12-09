import { describe, it, expect } from "vitest";
import * as net from "node:net";
import { buildMimeMessage, sendSmtpMail } from "@/lib/email/smtp";

describe("SMTP Client & Multipart MIME Builder", () => {
  it("constructs RFC-2045 multipart/alternative MIME messages with UTF-8 headers", () => {
    const { messageId, mime } = buildMimeMessage({
      fromEmail: "franciskojoamekeh@gmail.com",
      fromName: "Commefy",
      to: "merchant@example.com",
      subject: "Order Confirmation #101 — ₦25,000",
      text: "Hello!\n.Leading dot line test",
      html: "<p>Hello!</p>",
    });

    expect(messageId).toMatch(/^<[a-f0-9-]+@gmail\.com>$/);
    expect(mime).toContain("MIME-Version: 1.0");
    expect(mime).toContain("Content-Type: multipart/alternative; boundary=");
    expect(mime).toContain("To: <merchant@example.com>");
    expect(mime).toContain("<franciskojoamekeh@gmail.com>");
  });

  it("completes full SMTP AUTH LOGIN and DATA delivery handshake", async () => {
    const receivedCommands: string[] = [];
    let receivedData = "";

    const server = net.createServer((socket) => {
      socket.setEncoding("utf8");
      socket.write("220 smtp.mock.local ESMTP ready\r\n");

      let inData = false;
      let authStep = 0;
      let buf = "";

      socket.on("data", (chunk: string) => {
        buf += chunk;

        if (inData) {
          const endIdx = buf.indexOf("\r\n.\r\n");
          if (endIdx !== -1) {
            receivedData = buf.slice(0, endIdx);
            buf = buf.slice(endIdx + 5);
            inData = false;
            socket.write("250 2.0.0 OK queued\r\n");
          }
          return;
        }

        let idx: number;
        while ((idx = buf.indexOf("\r\n")) !== -1) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          receivedCommands.push(line);

          if (authStep === 1) {
            authStep = 2;
            socket.write("334 UGFzc3dvcmQ6\r\n");
          } else if (authStep === 2) {
            authStep = 0;
            socket.write("235 2.7.0 Accepted\r\n");
          } else if (line.startsWith("EHLO")) {
            socket.write("250-smtp.mock.local\r\n250 AUTH LOGIN PLAIN\r\n");
          } else if (line === "AUTH LOGIN") {
            authStep = 1;
            socket.write("334 VXNlcm5hbWU6\r\n");
          } else if (line.startsWith("MAIL FROM:") || line.startsWith("RCPT TO:")) {
            socket.write("250 2.1.0 OK\r\n");
          } else if (line === "DATA") {
            inData = true;
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
          } else if (line === "QUIT") {
            socket.write("221 2.0.0 Bye\r\n");
            socket.end();
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as net.AddressInfo;

    try {
      const res = await sendSmtpMail(
        {
          host: "127.0.0.1",
          port: address.port,
          user: "franciskojoamekeh@gmail.com",
          pass: "app_password_16_ch",
          fromEmail: "franciskojoamekeh@gmail.com",
          fromName: "Commefy",
          implicitTls: false,
          allowInsecurePlainAuth: true,
        },
        {
          to: "buyer@example.com",
          subject: "Test Receipt",
          text: "Your order is confirmed.",
          html: "<b>Your order is confirmed.</b>",
        },
      );

      expect(res.messageId).toContain("@gmail.com>");
      expect(receivedCommands).toContain("EHLO commefy.app");
      expect(receivedCommands).toContain("AUTH LOGIN");
      expect(receivedCommands).toContain("MAIL FROM:<franciskojoamekeh@gmail.com>");
      expect(receivedCommands).toContain("RCPT TO:<buyer@example.com>");
      expect(receivedData).toContain("Content-Type: text/html; charset=\"UTF-8\"");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
