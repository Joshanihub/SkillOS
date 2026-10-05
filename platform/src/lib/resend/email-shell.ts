/**
 * platform/src/lib/resend/email-shell.ts
 *
 * Enterprise-grade HTML email layout engine modeled after Stripe, Linear, and Vercel.
 * Delivers flawless rendering across desktop, webmail, and mobile mail clients
 * (Apple Mail, Gmail, Outlook 365, iOS/Android).
 */

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

export interface ShellOptions {
  title: string;
  previewText?: string;
  bodyHtml: string;
  antiPhishingCode?: string;
  unsubscribeUrl?: string;
}

export function renderEnterpriseEmailShell(opts: ShellOptions): string {
  const preview = opts.previewText
    ? `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">
        ${escapeHtml(opts.previewText)}
        &nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
      </div>`
    : "";

  const antiPhishing = opts.antiPhishingCode
    ? `<div style="padding: 10px 14px; background: #0F172A; border: 1px solid #1E293B; border-radius: 6px; margin-bottom: 24px; display: inline-block;">
        <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #94A3B8; font-weight: 600;">Security Anti-Phishing Code:</span>
        <strong style="font-size: 12px; font-family: monospace; color: #E8601F; margin-left: 6px;">${escapeHtml(opts.antiPhishingCode)}</strong>
       </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
  <title>${escapeHtml(opts.title)}</title>
  <!--[if mso]>
  <xml>
    <o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings>
  </xml>
  <![endif]-->
  <style>
    body {
      margin: 0;
      padding: 0;
      width: 100% !important;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
      background-color: #F8FAFC;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #0F172A;
    }
    table, td {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    img {
      border: 0;
      height: auto;
      line-height: 100%;
      outline: none;
      text-decoration: none;
      -ms-interpolation-mode: bicubic;
    }
    a {
      color: #E8601F;
      text-decoration: none;
    }
    .email-container {
      max-width: 580px;
      margin: 32px auto;
      background-color: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
    }
    .header-bar {
      background-color: #0B0F19;
      border-bottom: 2px solid #E8601F;
      padding: 24px 32px;
    }
    .content-body {
      padding: 36px 32px;
      font-size: 15px;
      line-height: 1.65;
      color: #334155;
    }
    .footer-bar {
      background-color: #F8FAFC;
      border-top: 1px solid #E2E8F0;
      padding: 24px 32px;
      font-size: 12px;
      line-height: 1.6;
      color: #64748B;
    }
    @media only screen and (max-width: 600px) {
      .email-container {
        margin: 0 !important;
        border-radius: 0 !important;
        border: none !important;
      }
      .content-body {
        padding: 24px 20px !important;
      }
      .header-bar, .footer-bar {
        padding: 20px !important;
      }
    }
  </style>
</head>
<body style="background-color: #F8FAFC; margin: 0; padding: 0;">
  ${preview}

  <!-- Main Outer Wrapper -->
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #F8FAFC; padding: 24px 12px;">
    <tr>
      <td align="center">
        <!-- Container Box -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-container" style="max-width: 580px; background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;">
          
          <!-- Header -->
          <tr>
            <td class="header-bar" style="background-color: #0B0F19; border-bottom: 2px solid #E8601F; padding: 24px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <span style="font-size: 20px; font-weight: 800; letter-spacing: -0.03em; color: #FAF7F2; text-decoration: none;">
                      Skill<span style="color: #E8601F;">OS</span>
                    </span>
                    <span style="display: inline-block; margin-left: 8px; padding: 2px 8px; border-radius: 9999px; background: rgba(232, 96, 31, 0.15); border: 1px solid rgba(232, 96, 31, 0.3); font-size: 10px; font-weight: 700; color: #E8601F; text-transform: uppercase; letter-spacing: 0.08em; vertical-align: middle;">
                      Platform
                    </span>
                  </td>
                  <td align="right">
                    <span style="font-size: 12px; color: #94A3B8; font-weight: 500;">AI Skills Operating System</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td class="content-body" style="padding: 36px 32px; font-size: 15px; line-height: 1.65; color: #334155;">
              ${antiPhishing}
              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="footer-bar" style="background-color: #F8FAFC; border-top: 1px solid #E2E8F0; padding: 24px 32px; font-size: 12px; line-height: 1.6; color: #64748B;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <p style="margin: 0 0 8px 0; font-weight: 600; color: #0F172A;">SkillOS Labs Inc.</p>
                    <p style="margin: 0 0 12px 0;">
                      The Open Standard for Auditable AI Skills · MCP-Native &amp; Model-Agnostic.<br>
                      Registered Developer Platform · License: Apache 2.0 / BSL 1.1
                    </p>
                    <p style="margin: 0; font-size: 11px; color: #94A3B8;">
                      <a href="https://founderskillos.xyz" style="color: #64748B; text-decoration: underline;">Platform</a> &middot;
                      <a href="https://founderskillos.xyz/docs" style="color: #64748B; text-decoration: underline;">Documentation</a> &middot;
                      <a href="https://founderskillos.xyz/support" style="color: #64748B; text-decoration: underline;">Help Center</a> &middot;
                      <a href="https://founderskillos.xyz/dashboard/settings" style="color: #64748B; text-decoration: underline;">Notification Preferences</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Reusable Component Helpers ───────────────────────────────────────────────

export function primaryButton(label: string, url: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 28px 0;">
      <tr>
        <td align="center" style="border-radius: 8px; background-color: #E8601F;">
          <a href="${escapeHtml(url)}" target="_blank" style="font-size: 14px; font-weight: 700; color: #FFFFFF; text-decoration: none; padding: 13px 26px; border-radius: 8px; border: 1px solid #E8601F; display: inline-block; letter-spacing: -0.01em;">
            ${escapeHtml(label)} &rarr;
          </a>
        </td>
      </tr>
    </table>
  `;
}

export function secondaryButton(label: string, url: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display: inline-block; margin: 12px 8px 12px 0;">
      <tr>
        <td align="center" style="border-radius: 8px; background-color: #F1F5F9; border: 1px solid #CBD5E1;">
          <a href="${escapeHtml(url)}" target="_blank" style="font-size: 13px; font-weight: 600; color: #334155; text-decoration: none; padding: 10px 20px; border-radius: 8px; display: inline-block;">
            ${escapeHtml(label)}
          </a>
        </td>
      </tr>
    </table>
  `;
}

export function calloutBlock(variant: "info" | "success" | "warning" | "alert", contentHtml: string): string {
  const configs = {
    info: { bg: "#F8FAFC", border: "#CBD5E1", text: "#1E293B" },
    success: { bg: "#F0FDF4", border: "#86EFAC", text: "#166534" },
    warning: { bg: "#FFFBEB", border: "#FDE68A", text: "#92400E" },
    alert: { bg: "#FEF2F2", border: "#FECACA", text: "#991B1B" },
  };
  const c = configs[variant];
  return `
    <div style="background-color: ${c.bg}; border: 1px solid ${c.border}; border-left: 4px solid ${c.border}; border-radius: 6px; padding: 14px 18px; margin: 20px 0; color: ${c.text}; font-size: 14px; line-height: 1.6;">
      ${contentHtml}
    </div>
  `;
}

export function specTable(rows: Array<{ label: string; value: string; isCode?: boolean }>): string {
  const rowHtml = rows.map((r, i) => `
    <tr style="border-bottom: 1px solid #F1F5F9; background-color: ${i % 2 === 0 ? "#FFFFFF" : "#F8FAFC"};">
      <td style="padding: 10px 14px; font-size: 13px; color: #64748B; font-weight: 600; width: 35%;">${escapeHtml(r.label)}</td>
      <td style="padding: 10px 14px; font-size: 13px; color: #0F172A; font-weight: 600; text-align: right;">
        ${r.isCode ? `<code style="font-family: monospace; font-size: 12px; background: #E2E8F0; padding: 2px 6px; border-radius: 4px;">${escapeHtml(r.value)}</code>` : escapeHtml(r.value)}
      </td>
    </tr>
  `).join("");

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 20px 0; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden;">
      ${rowHtml}
    </table>
  `;
}
