# Security Policy

Twelve Pages (`https://twelve-pages.com`) takes the security of our readers, contributors, developer tools, and Model Context Protocol (MCP) integrations seriously. This document matches our machine-readable [RFC 9116 `security.txt`](https://twelve-pages.com/.well-known/security.txt) policy.

## Scope & Supported Versions

Security updates are applied continuously to the production `main` branch and latest published packages:

| Surface / Component | Identifier / Location | Supported Version |
| :--- | :--- | :--- |
| **Twelve Pages Web Platform** | `https://twelve-pages.com` (`site/`) | Latest production deployment (`main`) |
| **Remote Streamable HTTP MCP API** | `https://twelve-pages.com/api/mcp` (`site/api/mcp.js`) | `1.1.x` / `main` |
| **Agent Markdown & Discovery Endpoints** | `/api/markdown-404`, `/.well-known/*`, `/llms.txt`, `/llms-full.txt` | Latest production deployment (`main`) |
| **Local `stdio` MCP Server Package** | `twelve-pages-mcp` (`mcp/`) | `>= 1.0.x` |
| **Interactive Browser Tools** | `https://twelve-pages.com/tools/*` | Latest production deployment (`main`) |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub Issues or pull requests.**

### Primary Channel — GitHub Private Security Advisories

Report vulnerabilities privately via GitHub Security Advisories:

- **Submit a Private Advisory**: <https://github.com/Cwander83/ai-field-guides/security/advisories/new>
- **Advisories Overview**: <https://github.com/Cwander83/ai-field-guides/security/advisories>
- **RFC 9116 `security.txt`**: <https://twelve-pages.com/.well-known/security.txt>

If you are unable to use GitHub Security Advisories, you may reach the editorial team via the contact channels listed at <https://twelve-pages.com/contact> (`editorial@twelve-pages.com`) to request an alternate encrypted handoff. Never include active exploit payloads against third-party systems in plaintext email.

### What to Include in Your Report

To help us triage and remediate quickly, please include:

1. Affected component (`twelve-pages.com`, `/api/mcp`, `twelve-pages-mcp`, CSP/headers, or build scripts).
2. Clear step-by-step reproduction instructions or a minimal proof-of-concept (`curl` request, MCP JSON-RPC payload, or URL).
3. Security impact assessment (for example: XSS, CSP bypass, SSRF, path traversal, dependency vulnerability, or prompt-injection/tool-schema spoofing in MCP responses).

## Response Timeline & SLA

| Milestone | Target SLA |
| :--- | :--- |
| **Initial Acknowledgment** | Within **48 hours** of submission |
| **Technical Triage & Severity Assessment** | Within **5 business days** |
| **Patch Deployment (Critical / High)** | Within **7–14 days** |
| **Patch Deployment (Medium / Low)** | Within **30 days** |

Once a fix is live on `twelve-pages.com` and merged to `main` (and published for `twelve-pages-mcp` if applicable), we coordinate public advisory publication and credit researchers who wish to be acknowledged.

## Safe-Harbor & Coordinated Disclosure Guidelines

We welcome good-faith security research conducted under the following guidelines:

- **Respect Service Availability**: Do not run automated denial-of-service (DoS), high-volume fuzzing, or rate-limit exhaustion attacks against `twelve-pages.com`, `/api/mcp`, or upstream Vercel/GitHub infrastructure.
- **Protect User & System Privacy**: Twelve Pages does not maintain user accounts or server-side personal databases; do not attempt to access non-public maintainer accounts, tokens, or hosting provider infrastructure.
- **Give Reasonable Time to Remediate**: Refrain from publicly disclosing vulnerability details until we have shipped a fix or mutually agreed on a disclosure date.

Good-faith research complying with this policy is authorized by Twelve Pages, and we will not pursue legal action against researchers who follow responsible coordinated disclosure.
